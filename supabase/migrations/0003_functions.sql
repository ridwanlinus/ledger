-- 0003_functions.sql — invariant akuntansi dipaksa di database
-- AKN-01 (jurnal seimbang), KAS-03/KAS-05, EVT-02/03, INT-01..05, PJK-02/05/09.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function app.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function app.region_code(p_region uuid)
returns text
language sql
stable
as $$
  select region_code from public.regions where id = p_region
$$;

-- Periode terkunci: spesifik daerah atau global (AKN-02)
create or replace function app.period_locked(p_region uuid, p_date date)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.periods p
    where p.status = 'LOCKED'
      and p.period_year = extract(year from p_date)::int
      and p.period_month = extract(month from p_date)::int
      and (p.region_id is null or p.region_id = p_region)
  )
$$;

create or replace function app.assert_posting_coa(p_code text)
returns void
language plpgsql
stable
as $$
declare
  v_coa public.coa;
begin
  select * into v_coa from public.coa where code = p_code;
  if not found then
    raise exception 'COA_TIDAK_DITEMUKAN: %', p_code;
  end if;
  if not v_coa.is_active then
    raise exception 'COA_NONAKTIF: %', p_code;
  end if;
  if not v_coa.is_posting then
    raise exception 'COA_BUKAN_AKUN_POSTING: %', p_code;
  end if;
end;
$$;

-- EVT-09: format kode event adalah konfigurasi (tax_parameters), bukan hardcode.
create or replace function app.event_code_pattern()
returns text
language sql
stable
as $$
  select coalesce(
    (select value_text from public.tax_parameters
      where key = 'EVENT_CODE_PATTERN' and value_text is not null
        and berlaku_mulai <= current_date
      order by berlaku_mulai desc limit 1),
    '^[A-Z0-9]{2}-[A-Z]{3}-[0-9]{4}$'
  )
$$;

create or replace function app.event_code_template()
returns text
language sql
stable
as $$
  select coalesce(
    (select value_text from public.tax_parameters
      where key = 'EVENT_CODE_TEMPLATE' and value_text is not null
        and berlaku_mulai <= current_date
      order by berlaku_mulai desc limit 1),
    '{pt}-{loc}-{seq4}'
  )
$$;

create or replace function app.next_counter(p_scope text, p_key text)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v int;
begin
  insert into app.sequences (scope, key, last_value)
  values (p_scope, p_key, 1)
  on conflict (scope, key) do update set last_value = app.sequences.last_value + 1
  returning last_value into v;
  return v;
end;
$$;

create or replace function app.next_journal_no(p_region uuid, p_date date)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text;
  v_seq int;
begin
  v_code := app.region_code(p_region);
  if v_code is null then
    raise exception 'KODE_DAERAH_BELUM_DIISI: daerah belum punya region_code (TBD-1)';
  end if;
  v_seq := app.next_counter('journal', p_region::text || ':' || to_char(p_date, 'YYYYMM'));
  return format('JV/%s/%s/%s', v_code, to_char(p_date, 'YYYYMM'), lpad(v_seq::text, 4, '0'));
end;
$$;

revoke execute on function app.next_counter(text, text) from public, anon, authenticated;
revoke execute on function app.next_journal_no(uuid, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------

-- COA-02: kode immutable setelah dipakai. Tidak ada hard delete (INT-01).
create or replace function app.guard_coa()
returns trigger
language plpgsql
as $$
begin
  if TG_OP = 'UPDATE' and new.code <> old.code then
    raise exception 'KODE_COA_IMMUTABLE: % tidak boleh diubah menjadi %', old.code, new.code;
  end if;
  if TG_OP = 'UPDATE' and new.is_posting and new.level <> 'POSTING' then
    raise exception 'HEADER_TIDAK_BOLEH_POSTING: %', new.code;
  end if;
  return new;
end;
$$;

drop trigger if exists coa_guard on public.coa;
create trigger coa_guard before update on public.coa
for each row execute function app.guard_coa();

-- EVT-01/EVT-02/EVT-04
create or replace function app.guard_event_code()
returns trigger
language plpgsql
as $$
declare
  v_code text;
begin
  if TG_OP = 'UPDATE' then
    if new.code <> old.code then
      raise exception 'KODE_EVENT_IMMUTABLE';
    end if;
    if old.status = 'VOID' and new.status <> 'VOID' then
      raise exception 'KODE_EVENT_VOID_FINAL';
    end if;
    if new.region_id <> old.region_id then
      raise exception 'DAERAH_KODE_EVENT_IMMUTABLE';
    end if;
  end if;

  if new.code !~ app.event_code_pattern() then
    raise exception 'FORMAT_KODE_EVENT_TIDAK_VALID: % (EVT-09)', new.code;
  end if;

  select region_code into v_code from public.regions where id = new.region_id;
  if v_code is null then
    raise exception 'KODE_DAERAH_BELUM_DIISI (TBD-1)';
  end if;
  if position('-' || v_code || '-' in new.code) = 0 then
    raise exception 'KODE_EVENT_BEDA_DAERAH: segmen lokasi harus % (EVT-02)', v_code;
  end if;
  return new;
end;
$$;

drop trigger if exists event_code_guard on public.event_codes;
create trigger event_code_guard before insert or update on public.event_codes
for each row execute function app.guard_event_code();

-- Buku kas: periode, COA, jenis pajak, kode event (KAS-03/04, AKN-02, PJK-02/05)
create or replace function app.guard_cash_entry()
returns trigger
language plpgsql
as $$
declare
  v_book public.cash_books;
  v_event_region uuid;
  v_coa public.coa;
begin
  if TG_OP = 'INSERT' then
    if new.status <> 'DRAFT' then
      raise exception 'ENTRY_HARUS_DRAFT_SAAT_DIBUAT';
    end if;
    new.journal_id := null;
  else
    if new.region_id <> old.region_id then
      raise exception 'DAERAH_ENTRY_IMMUTABLE';
    end if;

    if old.status = 'VOID' then
      raise exception 'ENTRY_VOID_FINAL';
    end if;

    if old.status = 'POSTED' then
      if new.status = 'VOID' and coalesce(current_setting('app.voiding', true), '') = 'on' then
        if (new.entry_date, new.debit, new.credit, new.coa_code, new.cash_book_id, new.description, new.event_code)
           is distinct from
           (old.entry_date, old.debit, old.credit, old.coa_code, old.cash_book_id, old.description, old.event_code) then
          raise exception 'VOID_TIDAK_BOLEH_MENGUBAH_NILAI';
        end if;
      else
        raise exception 'ENTRY_TERKUNCI: status % tidak bisa diedit (INT-02). Gunakan void.', old.status;
      end if;
    end if;

    if old.status = 'DRAFT' and new.status = 'DRAFT' and new.journal_id is distinct from old.journal_id then
      raise exception 'JURNAL_HANYA_DIBUAT_OLEH_SISTEM';
    end if;
  end if;

  if new.status = 'DRAFT' and app.period_locked(new.region_id, new.entry_date) then
    raise exception 'PERIODE_TERKUNCI: % tidak menerima transaksi (AKN-02)', to_char(new.entry_date, 'MM-YYYY');
  end if;

  select * into v_book from public.cash_books where id = new.cash_book_id;
  if not found or v_book.region_id <> new.region_id then
    raise exception 'BUKU_KAS_TIDAK_SESUAI_DAERAH';
  end if;

  select * into v_coa from public.coa where code = new.coa_code;
  if not found then
    raise exception 'COA_TIDAK_DITEMUKAN: %', new.coa_code;
  end if;
  if not v_coa.is_active or not v_coa.is_posting then
    raise exception 'COA_TIDAK_BISA_DIPAKAI: % (COA-02/COA-04)', new.coa_code;
  end if;

  if new.event_code is not null then
    select region_id into v_event_region from public.event_codes where code = new.event_code;
    if v_event_region is null then
      raise exception 'KODE_EVENT_TIDAK_DITEMUKAN: %', new.event_code;
    end if;
    if v_event_region <> new.region_id then
      raise exception 'KODE_EVENT_BEDA_DAERAH (EVT-02)';
    end if;
  end if;

  -- PJK-02: penjualan wajib punya flag PPN
  if v_coa.code like '4-%' then
    if new.ppn_flag is null then
      raise exception 'FLAG_PPN_WAJIB: akun penjualan % harus PPN atau NON_PPN (PJK-02)', v_coa.code;
    end if;
    if v_coa.code = '4-100' and new.ppn_flag <> 'PPN' then
      raise exception 'AKUN_4-100_HARUS_PPN';
    end if;
    if v_coa.code = '4-900' and new.ppn_flag <> 'NON_PPN' then
      raise exception 'AKUN_4-900_HARUS_NON_PPN';
    end if;
  end if;

  if new.ppn_flag = 'PPN' then
    if coalesce(new.ppn_amount, 0) <= 0 then
      raise exception 'NILAI_PPN_WAJIB: transaksi ber-PPN wajib mengisi DPP dan PPN (PJK-04)';
    end if;
    if new.ppn_amount >= greatest(new.debit, new.credit) then
      raise exception 'NILAI_PPN_MELEBIHI_TOTAL';
    end if;
  end if;

  -- PJK-05: PPh harus eksplisit
  if new.pph_jenis <> 'TIDAK_ADA' then
    if new.pph_arah is null then
      raise exception 'ARAH_PPH_WAJIB (PJK-05)';
    end if;
    if coalesce(new.pph_dpp, 0) <= 0 or new.pph_tarif is null or coalesce(new.pph_amount, 0) <= 0 then
      raise exception 'DATA_PPH_TIDAK_LENGKAP: DPP, tarif, dan jumlah wajib (PJK-05)';
    end if;
    if coalesce(btrim(new.pph_bukti_no), '') = '' or coalesce(btrim(new.pph_masa), '') = '' then
      raise exception 'BUKTI_POTONG_DAN_MASA_PPH_WAJIB (PJK-05)';
    end if;
  else
    new.pph_arah := null;
    new.pph_dpp := null;
    new.pph_tarif := null;
    new.pph_amount := null;
  end if;

  return new;
end;
$$;

drop trigger if exists cash_entry_guard on public.cash_entries;
create trigger cash_entry_guard before insert or update on public.cash_entries
for each row execute function app.guard_cash_entry();

-- AKN-01: jurnal seimbang, dan tidak boleh kosong.
create or replace function app.assert_journal_balanced()
returns trigger
language plpgsql
as $$
declare
  d numeric;
  c numeric;
begin
  select coalesce(sum(debit), 0), coalesce(sum(credit), 0)
    into d, c
  from public.journal_lines
  where journal_id = new.id;

  if d <> c then
    raise exception 'JURNAL_TIDAK_SEIMBANG: debit % vs kredit %', d, c;
  end if;
  if d = 0 then
    raise exception 'JURNAL_KOSONG';
  end if;
  return new;
end;
$$;

drop trigger if exists journal_balanced on public.journals;
create constraint trigger journal_balanced
after insert on public.journals
deferrable initially deferred
for each row execute function app.assert_journal_balanced();

-- AKN-02: periode terkunci menolak jurnal baru.
create or replace function app.guard_journal_period()
returns trigger
language plpgsql
as $$
begin
  if app.period_locked(new.region_id, new.journal_date) then
    raise exception 'PERIODE_TERKUNCI: jurnal % tidak bisa dibuat (AKN-02)', to_char(new.journal_date, 'MM-YYYY');
  end if;
  return new;
end;
$$;

drop trigger if exists journal_period_guard on public.journals;
create trigger journal_period_guard before insert on public.journals
for each row execute function app.guard_journal_period();

-- POP-02: status tidak boleh loncat.
create or replace function app.guard_po_status()
returns trigger
language plpgsql
as $$
declare
  v_old int;
  v_new int;
begin
  v_old := array_position(array['PO', 'PELAKSANAAN', 'SELESAI', 'DIINVOICEKAN', 'LUNAS']::text[], old.status_pelaksanaan::text);
  v_new := array_position(array['PO', 'PELAKSANAAN', 'SELESAI', 'DIINVOICEKAN', 'LUNAS']::text[], new.status_pelaksanaan::text);
  if v_new < v_old then
    raise exception 'STATUS_PO_TIDAK_BOLEH_MUNDUR (POP-02)';
  end if;
  if v_new > v_old + 1 then
    raise exception 'STATUS_PO_TIDAK_BOLEH_LONCAT (POP-02)';
  end if;
  return new;
end;
$$;

drop trigger if exists po_status_guard on public.po_progress;
create trigger po_status_guard before update on public.po_progress
for each row execute function app.guard_po_status();

-- INT-03/INT-04: audit append-only diisi trigger.
create or replace function app.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_region uuid;
  v_id text;
  v_email text;
begin
  if TG_OP <> 'INSERT' then v_before := to_jsonb(old); end if;
  if TG_OP <> 'DELETE' then v_after := to_jsonb(new); end if;

  v_region := coalesce((v_after ->> 'region_id')::uuid, (v_before ->> 'region_id')::uuid);
  if TG_TABLE_NAME = 'regions' then
    v_region := coalesce((v_after ->> 'id')::uuid, (v_before ->> 'id')::uuid);
  end if;
  v_id := coalesce(v_after ->> 'id', v_before ->> 'id');

  begin
    v_email := nullif(auth.jwt() ->> 'email', '');
  exception when others then
    v_email := null;
  end;

  insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id, region_id, before, after)
  values (
    (select auth.uid()), v_email, lower(TG_OP), TG_TABLE_NAME, v_id, v_region, v_before, v_after
  );

  return coalesce(new, old);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'coa', 'principals', 'tax_parameters', 'periods', 'cash_books', 'cash_entries',
    'journals', 'event_codes', 'po_progress', 'tax_documents', 'imports', 'regions', 'users'
  ]
  loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function app.audit_row()',
      t
    );
  end loop;
end;
$$;

-- updated_at otomatis (TEK-04)
do $$
declare
  t text;
begin
  foreach t in array array[
    'regions', 'users', 'coa', 'principals', 'event_codes', 'tax_parameters', 'periods',
    'cash_books', 'cash_entries', 'journals', 'po_progress', 'tax_documents', 'imports'
  ]
  loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    execute format(
      'create trigger touch_%1$s before update on public.%1$s for each row execute function app.touch_updated_at()',
      t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: event code otomatis (EVT-03)
-- ---------------------------------------------------------------------------

create or replace function public.create_event_code(
  p_principal_code text,
  p_sales_type text default null,
  p_program text default null,
  p_description text default null,
  p_region_id uuid default null
)
returns public.event_codes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_region uuid;
  v_code text;
  v_seq int;
  v_row public.event_codes;
begin
  v_region := coalesce(p_region_id, app.region_id());
  if v_region is null then
    raise exception 'DAERAH_TIDAK_DIKENAL';
  end if;
  if not (app.is_sysadmin() or v_region = app.region_id()) then
    raise exception 'AKSES_DITOLAK';
  end if;

  if not exists (select 1 from public.principals where code = p_principal_code and is_active) then
    raise exception 'PRINCIPAL_TIDAK_VALID: %', p_principal_code;
  end if;

  v_seq := app.next_counter('event', v_region::text || ':' || p_principal_code);
  if v_seq > 9999 then
    raise exception 'NOMOR_URUT_EVENT_HABIS';
  end if;

  v_code := app.region_code(v_region);
  if v_code is null then
    raise exception 'KODE_DAERAH_BELUM_DIISI (TBD-1)';
  end if;

  insert into public.event_codes (region_id, principal_code, code, seq, sales_type, program, description, status, created_by)
  values (
    v_region, p_principal_code,
    replace(
      replace(
        replace(app.event_code_template(), '{pt}', p_principal_code),
        '{loc}', v_code
      ),
      '{seq4}', lpad(v_seq::text, 4, '0')
    ),
    v_seq, p_sales_type, p_program, p_description, 'POSTED', auth.uid()
  )
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.create_event_code(text, text, text, text, uuid) to authenticated;

-- EVT-04: kode yang sudah dipakai hanya boleh di-void dengan alasan.
create or replace function public.void_event_code(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.event_codes;
begin
  select * into v_row from public.event_codes where id = p_id for update;
  if not found then
    raise exception 'KODE_EVENT_TIDAK_DITEMUKAN';
  end if;
  if not (app.is_sysadmin() or v_row.region_id = app.region_id()) then
    raise exception 'AKSES_DITOLAK';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'ALASAN_VOID_WAJIB';
  end if;
  if v_row.status = 'VOID' then
    raise exception 'KODE_EVENT_SUDAH_VOID';
  end if;

  update public.event_codes
  set status = 'VOID', void_reason = p_reason, updated_at = now(), updated_by = auth.uid()
  where id = p_id;
end;
$$;

grant execute on function public.void_event_code(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: posting buku kas -> jurnal double-entry (KAS-03, AKN-01, PJK-02)
-- ---------------------------------------------------------------------------

create or replace function public.post_cash_entry(p_entry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_entry public.cash_entries;
  v_book public.cash_books;
  v_journal_id uuid;
  v_no text;
  v_total numeric(18, 2);
  v_ppn numeric(18, 2) := 0;
  v_counter numeric(18, 2);
  v_tax_code text;
  v_book_coa text;
begin
  select * into v_entry from public.cash_entries where id = p_entry_id for update;
  if not found then
    raise exception 'ENTRY_TIDAK_DITEMUKAN';
  end if;
  if not (app.is_sysadmin() or v_entry.region_id = app.region_id()) then
    raise exception 'ENTRY_TIDAK_DITEMUKAN';
  end if;
  if v_entry.status <> 'DRAFT' then
    raise exception 'HANYA_DRAFT_YANG_BISA_DIPOSTING';
  end if;
  if app.period_locked(v_entry.region_id, v_entry.entry_date) then
    raise exception 'PERIODE_TERKUNCI (AKN-02)';
  end if;

  select * into v_book from public.cash_books where id = v_entry.cash_book_id;
  if not found then
    raise exception 'BUKU_KAS_TIDAK_DITEMUKAN';
  end if;

  perform app.assert_posting_coa(v_entry.coa_code);
  perform app.assert_posting_coa(v_book.coa_code);

  if v_entry.event_code is not null then
    if not exists (
      select 1 from public.event_codes
      where code = v_entry.event_code and region_id = v_entry.region_id and status <> 'VOID'
    ) then
      raise exception 'KODE_EVENT_TIDAK_VALID (EVT-01/EVT-04)';
    end if;
  end if;

  v_total := greatest(v_entry.debit, v_entry.credit);
  v_counter := v_total;

  -- PPN: pisahkan DPP dan PPN ke akun bertipe pajak (PJK-02/PJK-04).
  if v_entry.ppn_flag = 'PPN' and coalesce(v_entry.ppn_amount, 0) > 0 then
    v_ppn := v_entry.ppn_amount;
    v_counter := v_total - v_ppn;

    if v_entry.coa_code like '4-%' then
      select code into v_tax_code from public.coa
      where tax_type = 'PPN_KELUARAN' and is_active and is_posting
      order by code limit 1;
    else
      select code into v_tax_code from public.coa
      where tax_type = 'PPN_MASUKAN' and is_active and is_posting
      order by code limit 1;
    end if;

    -- Akun PPN masukan belum disetujui klien (COA-11 / TBD-13):
    -- posting sebagai bruto, tanpa memecah DPP.
    if v_tax_code is null then
      v_counter := v_total;
      v_ppn := 0;
    end if;
  end if;

  v_no := app.next_journal_no(v_entry.region_id, v_entry.entry_date);

  insert into public.journals (region_id, journal_no, journal_date, source, event_code, description, status, created_by)
  values (
    v_entry.region_id, v_no, v_entry.entry_date,
    (case when v_entry.import_id is null then 'CASH_BOOK' else 'IMPORT' end)::public.journal_source,
    v_entry.event_code,
    coalesce(v_entry.no_bukti || ' — ', '') || v_entry.description,
    'POSTED', auth.uid()
  )
  returning id into v_journal_id;

  if v_entry.debit > 0 then
    -- kas masuk: Dr kas/bank, Cr akun lawan (+ Cr PPN keluaran)
    insert into public.journal_lines (journal_id, region_id, coa_code, debit, credit, description, cash_entry_id)
    values (v_journal_id, v_entry.region_id, v_book.coa_code, v_total, 0, v_entry.description, v_entry.id),
           (v_journal_id, v_entry.region_id, v_entry.coa_code, 0, v_counter, v_entry.description, v_entry.id);

    if v_ppn > 0 then
      insert into public.journal_lines (journal_id, region_id, coa_code, debit, credit, description, cash_entry_id)
      values (v_journal_id, v_entry.region_id, v_tax_code, 0, v_ppn, 'PPN keluaran', v_entry.id);
    end if;
  else
    -- kas keluar: Dr akun lawan (+ Dr PPN masukan), Cr kas/bank
    insert into public.journal_lines (journal_id, region_id, coa_code, debit, credit, description, cash_entry_id)
    values (v_journal_id, v_entry.region_id, v_entry.coa_code, v_counter, 0, v_entry.description, v_entry.id),
           (v_journal_id, v_entry.region_id, v_book.coa_code, 0, v_total, v_entry.description, v_entry.id);

    if v_ppn > 0 then
      insert into public.journal_lines (journal_id, region_id, coa_code, debit, credit, description, cash_entry_id)
      values (v_journal_id, v_entry.region_id, v_tax_code, v_ppn, 0, 'PPN masukan', v_entry.id);
    end if;
  end if;

  update public.cash_entries
  set status = 'POSTED',
      journal_id = v_journal_id,
      ppn_dpp = case when v_ppn > 0 then v_counter else ppn_dpp end,
      updated_at = now(),
      updated_by = auth.uid()
  where id = p_entry_id;

  return v_journal_id;
end;
$$;

grant execute on function public.post_cash_entry(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: void dengan jurnal balik (INT-02)
-- ---------------------------------------------------------------------------

create or replace function public.void_cash_entry(p_entry_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_entry public.cash_entries;
  v_journal_id uuid;
  v_no text;
begin
  select * into v_entry from public.cash_entries where id = p_entry_id for update;
  if not found then
    raise exception 'ENTRY_TIDAK_DITEMUKAN';
  end if;
  if not (app.is_sysadmin() or v_entry.region_id = app.region_id()) then
    raise exception 'ENTRY_TIDAK_DITEMUKAN';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'ALASAN_VOID_WAJIB';
  end if;
  if v_entry.status <> 'POSTED' then
    raise exception 'HANYA_ENTRY_POSTED_YANG_BISA_DIVOID';
  end if;

  v_no := app.next_journal_no(v_entry.region_id, current_date);

  insert into public.journals (region_id, journal_no, journal_date, source, event_code, description, status, reversal_of, created_by)
  values (
    v_entry.region_id, v_no, current_date, 'REVERSAL', v_entry.event_code,
    'VOID ' || coalesce(v_entry.no_bukti || ' — ', '') || p_reason,
    'POSTED', v_entry.journal_id, auth.uid()
  )
  returning id into v_journal_id;

  insert into public.journal_lines (journal_id, region_id, coa_code, debit, credit, description, cash_entry_id)
  select v_journal_id, region_id, coa_code, credit, debit, 'VOID: ' || p_reason, cash_entry_id
  from public.journal_lines
  where journal_id = v_entry.journal_id;

  perform set_config('app.voiding', 'on', true);

  update public.cash_entries
  set status = 'VOID',
      void_reason = p_reason,
      voided_at = now(),
      voided_by = auth.uid(),
      updated_at = now(),
      updated_by = auth.uid()
  where id = p_entry_id;

  perform set_config('app.voiding', 'off', true);

  return v_journal_id;
end;
$$;

grant execute on function public.void_cash_entry(uuid, text) to authenticated;

-- Koreksi jurnal manual (SYSADMIN): jurnal balik penuh.
create or replace function public.reverse_journal(p_journal_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_j public.journals;
  v_new uuid;
  v_no text;
begin
  if not app.is_sysadmin() then
    raise exception 'AKSES_DITOLAK';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'ALASAN_WAJIB';
  end if;

  select * into v_j from public.journals where id = p_journal_id;
  if not found then
    raise exception 'JURNAL_TIDAK_DITEMUKAN';
  end if;
  if v_j.reversal_of is not null then
    raise exception 'JURNAL_INI_SUDAH_JURNAL_BALIK';
  end if;
  if exists (select 1 from public.journal_lines where journal_id = v_j.id and cash_entry_id is not null) then
    raise exception 'GUNAKAN_VOID_BUKU_KAS: jurnal buku kas dikoreksi lewat void transaksi (INT-02)';
  end if;

  v_no := app.next_journal_no(v_j.region_id, current_date);
  insert into public.journals (region_id, journal_no, journal_date, source, event_code, description, status, reversal_of, created_by)
  values (v_j.region_id, v_no, current_date, 'REVERSAL', v_j.event_code,
          'KOREKSI ' || v_j.journal_no || ' — ' || p_reason, 'POSTED', v_j.id, auth.uid())
  returning id into v_new;

  insert into public.journal_lines (journal_id, region_id, coa_code, debit, credit, description, cash_entry_id)
  select v_new, region_id, coa_code, credit, debit, 'KOREKSI: ' || p_reason, cash_entry_id
  from public.journal_lines where journal_id = v_j.id;

  return v_new;
end;
$$;

grant execute on function public.reverse_journal(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: periode & profil
-- ---------------------------------------------------------------------------

create or replace function public.complete_password_change()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'TIDAK_TERAUTENTIKASI';
  end if;
  update public.users
  set must_change_password = false, updated_at = now()
  where id = auth.uid();
end;
$$;

grant execute on function public.complete_password_change() to authenticated;

create or replace function public.set_period_status(
  p_year int,
  p_month int,
  p_region uuid,
  p_status public.period_status,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_sysadmin() then
    raise exception 'AKSES_DITOLAK';
  end if;

  update public.periods
  set status = p_status,
      note = p_note,
      locked_at = case when p_status = 'LOCKED' then now() else null end,
      locked_by = case when p_status = 'LOCKED' then auth.uid() else null end,
      updated_at = now()
  where period_year = p_year
    and period_month = p_month
    and coalesce(region_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(p_region, '00000000-0000-0000-0000-000000000000'::uuid);

  if not found then
    insert into public.periods (region_id, period_year, period_month, status, locked_at, locked_by, note)
    values (
      p_region, p_year, p_month, p_status,
      case when p_status = 'LOCKED' then now() else null end,
      case when p_status = 'LOCKED' then auth.uid() else null end,
      p_note
    );
  end if;
end;
$$;

grant execute on function public.set_period_status(int, int, uuid, public.period_status, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Laporan: Neraca Lajur (AKN-03)
-- ---------------------------------------------------------------------------

create or replace function public.report_trial_balance(p_region uuid, p_year int, p_month int)
returns table (
  coa_code text,
  coa_name text,
  report public.report_type,
  level text,
  parent_code text,
  is_posting boolean,
  normal_balance public.normal_balance,
  classification text,
  fiscal_treatment text,
  opening numeric,
  mut_debit numeric,
  mut_credit numeric,
  ending numeric
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_region uuid;
  v_start date;
  v_end date;
begin
  v_region := case when app.is_sysadmin() then p_region else app.region_id() end;
  if v_region is null and not app.is_sysadmin() then
    raise exception 'AKSES_DITOLAK';
  end if;

  v_start := make_date(p_year, p_month, 1);
  v_end := (v_start + interval '1 month')::date;

  return query
  with agg as (
    select
      jl.coa_code as code,
      coalesce(sum(case when j.journal_date < v_start then jl.debit - jl.credit end), 0) as open_amt,
      coalesce(sum(case when j.journal_date >= v_start then jl.debit end), 0) as md,
      coalesce(sum(case when j.journal_date >= v_start then jl.credit end), 0) as mk
    from public.journal_lines jl
    join public.journals j on j.id = jl.journal_id
    where j.status = 'POSTED'
      and j.journal_date < v_end
      and (v_region is null or j.region_id = v_region)
    group by jl.coa_code
  )
  select
    c.code,
    c.name,
    c.report,
    c.level,
    c.parent_code,
    c.is_posting,
    c.normal_balance,
    case
      when cc.id is null then null
      else cc.report::text || '/' || cc.group_code || coalesce('/' || cc.subgroup_code, '')
    end,
    c.fiscal_treatment,
    coalesce(a.open_amt, 0)::numeric,
    coalesce(a.md, 0)::numeric,
    coalesce(a.mk, 0)::numeric,
    (coalesce(a.open_amt, 0) + coalesce(a.md, 0) - coalesce(a.mk, 0))::numeric
  from public.coa c
  left join agg a on a.code = c.code
  left join public.coa_classification cc on cc.id = c.classification_id
  order by c.code;
end;
$$;

grant execute on function public.report_trial_balance(uuid, int, int) to authenticated;

-- Buku besar per akun
create or replace function public.report_ledger(p_region uuid, p_year int, p_month int, p_coa text)
returns table (
  journal_id uuid,
  journal_no text,
  journal_date date,
  description text,
  coa_code text,
  debit numeric,
  credit numeric,
  event_code text,
  source public.journal_source,
  balance numeric
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_region uuid;
  v_start date;
  v_end date;
  v_opening numeric;
begin
  v_region := case when app.is_sysadmin() then p_region else app.region_id() end;
  v_start := make_date(p_year, p_month, 1);
  v_end := (v_start + interval '1 month')::date;

  select coalesce(sum(jl.debit - jl.credit), 0)
    into v_opening
  from public.journal_lines jl
  join public.journals j on j.id = jl.journal_id
  where j.status = 'POSTED'
    and jl.coa_code = p_coa
    and j.journal_date < v_start
    and (v_region is null or j.region_id = v_region);

  return query
  with lines as (
    select
      jl.id as line_id,
      j.id,
      j.journal_no as jno,
      j.journal_date as jdate,
      coalesce(jl.description, j.description) as descr,
      jl.coa_code as code,
      jl.debit as d,
      jl.credit as c,
      j.event_code as evt,
      j.source as src
    from public.journal_lines jl
    join public.journals j on j.id = jl.journal_id
    where j.status = 'POSTED'
      and jl.coa_code = p_coa
      and j.journal_date >= v_start
      and j.journal_date < v_end
      and (v_region is null or j.region_id = v_region)
  )
  select
    l.id,
    l.jno,
    l.jdate,
    l.descr,
    l.code,
    l.d,
    l.c,
    l.evt,
    l.src,
    (v_opening + sum(l.d - l.c) over (order by l.jdate, l.jno, l.line_id))::numeric as balance
  from lines l
  order by l.jdate, l.jno, l.line_id;
end;
$$;

grant execute on function public.report_ledger(uuid, int, int, text) to authenticated;

-- Buku kas + saldo berjalan (KAS-02, KAS-05)
create or replace function public.cash_book_ledger(p_book_id uuid, p_from date, p_to date)
returns table (
  entry_id uuid,
  entry_date date,
  no_bukti text,
  event_code text,
  description text,
  coa_code text,
  coa_name text,
  debit numeric,
  credit numeric,
  status public.record_status,
  journal_no text,
  balance numeric
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_book public.cash_books;
  v_opening numeric;
begin
  select * into v_book from public.cash_books where id = p_book_id;
  if not found then
    return;
  end if;
  if not (app.is_sysadmin() or v_book.region_id = app.region_id()) then
    raise exception 'AKSES_DITOLAK';
  end if;

  select
    v_book.opening_balance
    + coalesce(sum(case when e.entry_date < p_from then e.debit - e.credit end), 0)
  into v_opening
  from public.cash_entries e
  where e.cash_book_id = p_book_id and e.status = 'POSTED';

  return query
  with rows as (
    select
      e.id,
      e.entry_date as edate,
      e.no_bukti as bukti,
      e.event_code as evt,
      e.description as descr,
      e.coa_code as code,
      c.name as cname,
      e.debit as d,
      e.credit as cr,
      e.status as st,
      j.journal_no as jno,
      sum(case when e.status = 'POSTED' then e.debit - e.credit else 0 end)
        over (order by e.entry_date, e.created_at, e.id) as delta,
      e.created_at
    from public.cash_entries e
    left join public.coa c on c.code = e.coa_code
    left join public.journals j on j.id = e.journal_id
    where e.cash_book_id = p_book_id
      and e.entry_date between p_from and p_to
  )
  select
    r.id, r.edate, r.bukti, r.evt, r.descr, r.code, r.cname,
    r.d, r.cr, r.st, r.jno,
    (v_opening + r.delta)::numeric
  from rows r
  order by r.edate, r.created_at, r.id;
end;
$$;

grant execute on function public.cash_book_ledger(uuid, date, date) to authenticated;

-- Rekap PPN per masa (PJK-10)
create or replace function public.report_ppn(p_region uuid, p_year int)
returns table (
  masa int,
  ppn_keluaran numeric,
  ppn_masukan numeric,
  omzet numeric,
  dpp_faktur numeric,
  ppn_faktur numeric
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_region uuid;
begin
  v_region := case when app.is_sysadmin() then p_region else app.region_id() end;

  return query
  with months as (select generate_series(1, 12) as m),
  jl as (
    select
      j.period_month as m,
      c.tax_type,
      jl.debit as d,
      jl.credit as c,
      c.code as code
    from public.journal_lines jl
    join public.journals j on j.id = jl.journal_id
    join public.coa c on c.code = jl.coa_code
    where j.status = 'POSTED'
      and j.period_year = p_year
      and (v_region is null or j.region_id = v_region)
  ),
  agg as (
    select
      m,
      coalesce(sum(case when tax_type = 'PPN_KELUARAN' then c - d end), 0) as ppn_out,
      coalesce(sum(case when tax_type = 'PPN_MASUKAN' then d - c end), 0) as ppn_in,
      coalesce(sum(case when code like '4-%' then c - d end), 0) as omzet
    from jl
    group by m
  ),
  docs as (
    select
      masa_month as m,
      coalesce(sum(dpp), 0) as dpp,
      coalesce(sum(ppn_amount), 0) as ppn
    from public.tax_documents
    where doc_type = 'FAKTUR_KELUARAN'
      and masa_year = p_year
      and (v_region is null or region_id = v_region)
    group by masa_month
  )
  select
    months.m,
    coalesce(agg.ppn_out, 0)::numeric,
    coalesce(agg.ppn_in, 0)::numeric,
    coalesce(agg.omzet, 0)::numeric,
    coalesce(docs.dpp, 0)::numeric,
    coalesce(docs.ppn, 0)::numeric
  from months
  left join agg on agg.m = months.m
  left join docs on docs.m = months.m
  order by months.m;
end;
$$;

grant execute on function public.report_ppn(uuid, int) to authenticated;

-- Rekap PPh dipotong/dipungut per masa (PJK-10)
create or replace function public.report_pph(p_region uuid, p_year int)
returns table (
  masa int,
  pph_jenis text,
  arah text,
  dpp numeric,
  pph numeric,
  jumlah bigint
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_region uuid;
begin
  v_region := case when app.is_sysadmin() then p_region else app.region_id() end;

  return query
  select
    extract(month from e.entry_date)::int as masa,
    e.pph_jenis,
    coalesce(e.pph_arah, '-') as arah,
    coalesce(sum(e.pph_dpp), 0)::numeric,
    coalesce(sum(e.pph_amount), 0)::numeric,
    count(*)::bigint
  from public.cash_entries e
  where e.status = 'POSTED'
    and e.pph_jenis <> 'TIDAK_ADA'
    and extract(year from e.entry_date)::int = p_year
    and (v_region is null or e.region_id = v_region)
  group by 1, 2, 3
  order by 1, 2, 3;
end;
$$;

grant execute on function public.report_pph(uuid, int) to authenticated;

-- Daftar buku kas + saldo berjalan (KAS-05)
create or replace function public.report_cash_books(p_region uuid)
returns table (
  id uuid,
  region_id uuid,
  region_code text,
  region_name text,
  coa_code text,
  name text,
  opening_balance numeric,
  opening_date date,
  saldo numeric,
  is_active boolean
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_region uuid;
begin
  v_region := case when app.is_sysadmin() then p_region else app.region_id() end;

  return query
  select
    b.id, b.region_id, r.region_code, r.name, b.coa_code, b.name,
    b.opening_balance, b.opening_date,
    (b.opening_balance + coalesce(sum(case when e.status = 'POSTED' then e.debit - e.credit end), 0))::numeric as saldo,
    b.is_active
  from public.cash_books b
  join public.regions r on r.id = b.region_id
  left join public.cash_entries e on e.cash_book_id = b.id
  where (v_region is null or b.region_id = v_region)
  group by b.id, b.region_id, r.region_code, r.name, b.coa_code, b.name, b.opening_balance, b.opening_date, b.is_active
  order by r.name, b.name;
end;
$$;

grant execute on function public.report_cash_books(uuid) to authenticated;

-- Ringkasan piutang & PO (POP-03)
create or replace function public.report_po_summary(p_region uuid)
returns table (
  region_id uuid,
  region_code text,
  region_name text,
  belum integer,
  sebagian integer,
  lunas integer,
  nilai_belum_lunas numeric
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_region uuid;
begin
  v_region := case when app.is_sysadmin() then p_region else app.region_id() end;

  return query
  select
    r.id,
    r.region_code,
    r.name,
    count(*) filter (where p.status_pembayaran = 'BELUM')::int,
    count(*) filter (where p.status_pembayaran = 'SEBAGIAN')::int,
    count(*) filter (where p.status_pembayaran = 'LUNAS')::int,
    coalesce(sum(case when p.status_pembayaran <> 'LUNAS' then p.nilai_po end), 0)::numeric
  from public.po_progress p
  join public.regions r on r.id = p.region_id
  where (v_region is null or p.region_id = v_region)
  group by r.id, r.region_code, r.name
  order by r.name;
end;
$$;

grant execute on function public.report_po_summary(uuid) to authenticated;
