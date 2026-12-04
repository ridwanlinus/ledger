-- 0002_rls.sql — isolasi tenant dipaksa di lapisan data (ISO-03)

-- ---------------------------------------------------------------------------
-- Session helpers. SECURITY DEFINER so they can read public.users without
-- recursive RLS. Region and role always come from the DB, never the request.
-- ---------------------------------------------------------------------------

create or replace function app.region_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.region_id
  from public.users u
  where u.id = auth.uid() and u.is_active
$$;

create or replace function app.is_sysadmin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid() and u.is_active and u.role = 'SYSADMIN'
  )
$$;

create or replace function app.current_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.role::text from public.users u where u.id = auth.uid() and u.is_active
$$;

grant execute on function app.region_id() to authenticated, anon;
grant execute on function app.is_sysadmin() to authenticated, anon;
grant execute on function app.current_role() to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------

alter table public.regions enable row level security;
alter table public.users enable row level security;
alter table public.coa enable row level security;
alter table public.coa_classification enable row level security;
alter table public.principals enable row level security;
alter table public.event_codes enable row level security;
alter table public.cash_books enable row level security;
alter table public.cash_entries enable row level security;
alter table public.journals enable row level security;
alter table public.journal_lines enable row level security;
alter table public.periods enable row level security;
alter table public.imports enable row level security;
alter table public.import_rows enable row level security;
alter table public.po_progress enable row level security;
alter table public.tax_parameters enable row level security;
alter table public.tax_documents enable row level security;
alter table public.attachments enable row level security;
alter table public.audit_logs enable row level security;

-- ---------------------------------------------------------------------------
-- Regions
-- ---------------------------------------------------------------------------

create policy regions_select on public.regions
  for select to authenticated
  using (app.is_sysadmin() or id = app.region_id());

create policy regions_write on public.regions
  for insert to authenticated with check (app.is_sysadmin());
create policy regions_update on public.regions
  for update to authenticated using (app.is_sysadmin()) with check (app.is_sysadmin());

-- ---------------------------------------------------------------------------
-- Users (ROL-01/ROL-03: PIC hanya bisa membaca dirinya sendiri)
-- ---------------------------------------------------------------------------

create policy users_select on public.users
  for select to authenticated
  using (id = auth.uid() or app.is_sysadmin());

create policy users_update on public.users
  for update to authenticated
  using (app.is_sysadmin())
  with check (app.is_sysadmin());

create policy users_insert on public.users
  for insert to authenticated with check (app.is_sysadmin());

-- ---------------------------------------------------------------------------
-- Global masters — read for all authenticated, write only SYSADMIN (COA-01)
-- ---------------------------------------------------------------------------

create policy coa_select on public.coa for select to authenticated using (true);
create policy coa_insert on public.coa for insert to authenticated with check (app.is_sysadmin());
create policy coa_update on public.coa for update to authenticated
  using (app.is_sysadmin()) with check (app.is_sysadmin());

create policy coa_class_select on public.coa_classification for select to authenticated using (true);
create policy coa_class_write on public.coa_classification for insert to authenticated
  with check (app.is_sysadmin());
create policy coa_class_update on public.coa_classification for update to authenticated
  using (app.is_sysadmin()) with check (app.is_sysadmin());

create policy principals_select on public.principals for select to authenticated using (true);
create policy principals_write on public.principals for insert to authenticated with check (app.is_sysadmin());
create policy principals_update on public.principals for update to authenticated
  using (app.is_sysadmin()) with check (app.is_sysadmin());

create policy tax_params_select on public.tax_parameters for select to authenticated using (true);
create policy tax_params_write on public.tax_parameters for insert to authenticated with check (app.is_sysadmin());
create policy tax_params_update on public.tax_parameters for update to authenticated
  using (app.is_sysadmin()) with check (app.is_sysadmin());

-- ---------------------------------------------------------------------------
-- Tenant tables
-- ---------------------------------------------------------------------------

create policy event_codes_select on public.event_codes for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy event_codes_insert on public.event_codes for insert to authenticated
  with check (app.is_sysadmin() or region_id = app.region_id());
create policy event_codes_update on public.event_codes for update to authenticated
  using (app.is_sysadmin() or region_id = app.region_id())
  with check (app.is_sysadmin() or region_id = app.region_id());

create policy cash_books_select on public.cash_books for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy cash_books_write on public.cash_books for insert to authenticated
  with check (app.is_sysadmin());
create policy cash_books_update on public.cash_books for update to authenticated
  using (app.is_sysadmin()) with check (app.is_sysadmin());

create policy cash_entries_select on public.cash_entries for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy cash_entries_insert on public.cash_entries for insert to authenticated
  with check (app.is_sysadmin() or region_id = app.region_id());
create policy cash_entries_update on public.cash_entries for update to authenticated
  using (app.is_sysadmin() or (region_id = app.region_id() and status = 'DRAFT'))
  with check (app.is_sysadmin() or region_id = app.region_id());

-- Journals are written only through SECURITY DEFINER functions (AKN-01).
create policy journals_select on public.journals for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy journal_lines_select on public.journal_lines for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());

create policy periods_select on public.periods for select to authenticated
  using (app.is_sysadmin() or region_id is null or region_id = app.region_id());
create policy periods_write on public.periods for insert to authenticated with check (app.is_sysadmin());
create policy periods_update on public.periods for update to authenticated
  using (app.is_sysadmin()) with check (app.is_sysadmin());

create policy imports_select on public.imports for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy imports_insert on public.imports for insert to authenticated
  with check (app.is_sysadmin() or region_id = app.region_id());
create policy imports_update on public.imports for update to authenticated
  using (app.is_sysadmin() or region_id = app.region_id())
  with check (app.is_sysadmin() or region_id = app.region_id());

create policy import_rows_select on public.import_rows for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy import_rows_insert on public.import_rows for insert to authenticated
  with check (app.is_sysadmin() or region_id = app.region_id());

create policy po_select on public.po_progress for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy po_insert on public.po_progress for insert to authenticated
  with check (app.is_sysadmin() or region_id = app.region_id());
create policy po_update on public.po_progress for update to authenticated
  using (app.is_sysadmin() or region_id = app.region_id())
  with check (app.is_sysadmin() or region_id = app.region_id());

create policy tax_docs_select on public.tax_documents for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy tax_docs_insert on public.tax_documents for insert to authenticated
  with check (app.is_sysadmin() or region_id = app.region_id());
create policy tax_docs_update on public.tax_documents for update to authenticated
  using (app.is_sysadmin() or region_id = app.region_id())
  with check (app.is_sysadmin() or region_id = app.region_id());

create policy attachments_select on public.attachments for select to authenticated
  using (app.is_sysadmin() or region_id = app.region_id());
create policy attachments_insert on public.attachments for insert to authenticated
  with check (app.is_sysadmin() or region_id = app.region_id());

-- Append-only: read for SYSADMIN; no update/delete policy at all (INT-03).
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (app.is_sysadmin());

-- ---------------------------------------------------------------------------
-- Storage policies (INT-05): object path starts with region_id
-- ---------------------------------------------------------------------------

create policy attachments_storage_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attachments'
    and (app.is_sysadmin() or (storage.foldername(name))[1] = app.region_id()::text)
  );

create policy attachments_storage_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and (app.is_sysadmin() or (storage.foldername(name))[1] = app.region_id()::text)
  );

-- ---------------------------------------------------------------------------
-- Grants: no DELETE anywhere (INT-01), no direct journal writes.
-- ---------------------------------------------------------------------------

grant select on public.regions, public.users, public.coa, public.coa_classification,
  public.principals, public.tax_parameters, public.periods, public.cash_books,
  public.journals, public.journal_lines, public.audit_logs, public.attachments
  to authenticated;

-- event_codes tidak diberi INSERT/UPDATE: nomor urut wajib lewat RPC (EVT-03).
grant select, insert, update on public.cash_entries, public.po_progress,
  public.tax_documents, public.imports, public.import_rows to authenticated;
grant select on public.event_codes to authenticated;

grant insert, update on public.users, public.coa, public.coa_classification,
  public.principals, public.tax_parameters, public.regions, public.cash_books,
  public.periods to authenticated;

grant insert on public.attachments to authenticated;
grant insert on public.audit_logs to service_role;
grant all on public.audit_logs to service_role;
grant all on app.sequences to service_role;

-- Minimise anon surface: only the login page needs the anon key.
revoke all on public.users from anon;
