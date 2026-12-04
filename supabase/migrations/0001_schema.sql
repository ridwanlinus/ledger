-- 0001_schema.sql — PK Ledger
-- Shared database, shared schema, region_id on every tenant table (TEK-01, ISO-01).

create extension if not exists pgcrypto;

create schema if not exists app;
grant usage on schema app to authenticated, anon, service_role;

create type public.user_role as enum ('SYSADMIN', 'PIC');
create type public.report_type as enum ('NR', 'RL');
create type public.normal_balance as enum ('D', 'K');
create type public.record_status as enum ('DRAFT', 'POSTED', 'VOID');
create type public.tax_ppn_flag as enum ('PPN', 'NON_PPN');
create type public.journal_source as enum ('CASH_BOOK', 'IMPORT', 'MANUAL', 'REVERSAL');
create type public.period_status as enum ('OPEN', 'LOCKED');
create type public.import_status as enum ('UPLOADED', 'VALIDATED', 'COMMITTED', 'ROLLED_BACK');
create type public.po_status as enum ('PO', 'PELAKSANAAN', 'SELESAI', 'DIINVOICEKAN', 'LUNAS');
create type public.payment_status as enum ('BELUM', 'SEBAGIAN', 'LUNAS');
create type public.tax_doc_type as enum (
  'FAKTUR_KELUARAN', 'FAKTUR_MASUKAN', 'BUKTI_POTONG_DITERIMA', 'BUKTI_POTONG_DITERBITKAN'
);

-- ---------------------------------------------------------------------------
-- Master
-- ---------------------------------------------------------------------------

create table public.regions (
  id uuid primary key default gen_random_uuid(),
  -- NULL only for the 13 regions whose code is still unknown (TBD-1).
  region_code text unique check (region_code ~ '^[A-Z]{3}$'),
  name text not null,
  address text,
  tax_id text check (tax_id ~ '^[0-9]{16}$'),          -- PJK-08: NPWP 16 digit
  nitku text,                                           -- PJK-08
  opening_balance_date date,
  is_active boolean not null default true,
  is_placeholder boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table public.users (
  id uuid primary key references auth.users (id) on delete restrict,
  email text not null unique,
  full_name text not null,
  role public.user_role not null,
  region_id uuid references public.regions (id),
  is_active boolean not null default true,
  must_change_password boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint pic_requires_region check (role <> 'PIC' or region_id is not null)
);

-- ROL-02: at most one active PIC per region.
create unique index users_one_active_pic_per_region
  on public.users (region_id)
  where role = 'PIC' and is_active;

create table public.coa_classification (
  id uuid primary key default gen_random_uuid(),
  report public.report_type not null,
  group_code text not null,
  subgroup_code text,
  label text,
  sort_order int not null default 0,
  unique (report, group_code, subgroup_code)
);

create table public.coa (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[1-9]-[0-9]{3}$'),   -- COA-02
  name text not null,
  level text not null check (level in ('H1', 'H2', 'H3', 'POSTING')),
  parent_code text references public.coa (code),
  report public.report_type not null,
  normal_balance public.normal_balance not null,
  is_posting boolean not null default false,
  is_contra boolean not null default false,                      -- COA-03 "(ya)"
  is_active boolean not null default true,                        -- COA-01/02
  classification_id uuid references public.coa_classification (id),
  tax_type text check (tax_type in (
    'PPN_KELUARAN', 'PPN_MASUKAN', 'PPH21', 'PPH22_DIMUKA', 'PPH23_DIMUKA',
    'PPH23_HUTANG', 'PPH25_DIMUKA', 'PPH_FINAL_HUTANG', 'PPH_FINAL_BEBAN',
    'PPH_BADAN_HUTANG', 'PPH_BADAN_BEBAN', 'PBB', 'DENDA_PAJAK'
  )),
  fiscal_treatment text not null default 'PERLU_TELAAH'
    check (fiscal_treatment in ('DEDUCTIBLE', 'NON_DEDUCTIBLE', 'FINAL', 'NON_OBJEK', 'PERLU_TELAAH')),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint header_not_posting check (level = 'POSTING' or is_posting = false)
);

create index coa_parent_idx on public.coa (parent_code);

create table public.principals (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{2}$'),      -- EVT-01
  name text not null,
  receivable_coa_code text not null references public.coa (code),-- EVT-06
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.event_codes (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  principal_code text not null references public.principals (code),
  -- Format divalidasi trigger dari tax_parameters (EVT-09: konfigurasi, bukan hardcode).
  code text not null unique,
  seq int not null check (seq between 1 and 9999),
  sales_type text check (sales_type in ('MF', 'PB', 'MG')),
  program text,
  description text,
  status public.record_status not null default 'POSTED',
  void_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (region_id, principal_code, seq)
);

create table public.tax_parameters (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  label text,
  value_numeric numeric(14, 6),
  value_text text,
  value_json jsonb,
  berlaku_mulai date not null,                                   -- PJK-09
  berlaku_sampai date,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (key, berlaku_mulai)
);

create table public.periods (
  id uuid primary key default gen_random_uuid(),
  region_id uuid references public.regions (id),                 -- NULL = berlaku global
  period_year int not null check (period_year between 2000 and 2100),
  period_month int not null check (period_month between 1 and 12),
  status public.period_status not null default 'OPEN',
  locked_at timestamptz,
  locked_by uuid,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index periods_scope_unique
  on public.periods (coalesce(region_id, '00000000-0000-0000-0000-000000000000'::uuid), period_year, period_month);

-- ---------------------------------------------------------------------------
-- Buku Kas & Jurnal
-- ---------------------------------------------------------------------------

create table public.cash_books (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  coa_code text not null references public.coa (code),
  name text not null,
  opening_balance numeric(18, 2) not null default 0,             -- KAS-05
  opening_date date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (region_id, coa_code)
);

create table public.journals (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  journal_no text not null,
  journal_date date not null,
  source public.journal_source not null,
  event_code text references public.event_codes (code),
  description text,
  status public.record_status not null default 'POSTED',
  reversal_of uuid references public.journals (id),
  period_year int generated always as (extract(year from journal_date)::int) stored,
  period_month int generated always as (extract(month from journal_date)::int) stored,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (region_id, journal_no)
);

create table public.cash_entries (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  cash_book_id uuid not null references public.cash_books (id),
  entry_date date not null,
  no_bukti text,
  event_code text references public.event_codes (code),
  description text not null,
  debit numeric(18, 2) not null default 0 check (debit >= 0),
  credit numeric(18, 2) not null default 0 check (credit >= 0),
  coa_code text not null references public.coa (code),
  ppn_flag public.tax_ppn_flag,                                  -- PJK-02
  ppn_reason text,
  ppn_dpp numeric(18, 2),
  ppn_amount numeric(18, 2) check (ppn_amount is null or ppn_amount >= 0),
  pph_jenis text not null default 'TIDAK_ADA',                   -- PJK-05
  pph_arah text check (pph_arah in ('DIPOTONG_PIHAK_LAIN', 'KAMI_POTONG')),
  pph_dpp numeric(18, 2),
  pph_tarif numeric(9, 4),
  pph_amount numeric(18, 2),
  pph_bukti_no text,
  pph_masa text,
  status public.record_status not null default 'DRAFT',
  journal_id uuid,
  import_id uuid,
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint one_sided_amount check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0)),
  constraint non_ppn_reason check (ppn_flag <> 'NON_PPN' or (ppn_reason is not null and length(btrim(ppn_reason)) > 0))
);

create index cash_entries_region_date_idx on public.cash_entries (region_id, entry_date);  -- TEK-06
create index cash_entries_book_idx on public.cash_entries (cash_book_id, entry_date);
create index cash_entries_event_idx on public.cash_entries (event_code);

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  journal_id uuid not null references public.journals (id) on delete restrict,
  region_id uuid not null references public.regions (id),
  coa_code text not null references public.coa (code),
  debit numeric(18, 2) not null default 0 check (debit >= 0),
  credit numeric(18, 2) not null default 0 check (credit >= 0),
  description text,
  cash_entry_id uuid references public.cash_entries (id),
  created_at timestamptz not null default now(),
  constraint line_one_sided check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);

create index journal_lines_region_coa_idx on public.journal_lines (region_id, coa_code);
create index journal_lines_journal_idx on public.journal_lines (journal_id);
create index journals_region_date_idx on public.journals (region_id, journal_date, status);

-- ---------------------------------------------------------------------------
-- Pajak
-- ---------------------------------------------------------------------------

create table public.tax_documents (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  doc_type public.tax_doc_type not null,
  doc_number text not null,                                      -- diisi dari Coretax (PJK-04)
  doc_date date not null,
  counterpart_name text not null,
  counterpart_tax_id text check (counterpart_tax_id ~ '^[0-9]{16}$'),
  transaction_code text,
  dpp numeric(18, 2) not null default 0,
  ppn_amount numeric(18, 2) default 0,
  pph_jenis text,
  pph_amount numeric(18, 2),
  masa_year int not null,
  masa_month int not null check (masa_month between 1 and 12),
  cash_entry_id uuid references public.cash_entries (id),
  journal_id uuid references public.journals (id),
  notes text,
  status public.record_status not null default 'POSTED',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (region_id, doc_type, doc_number)
);

create index tax_documents_region_masa_idx on public.tax_documents (region_id, masa_year, masa_month);

-- ---------------------------------------------------------------------------
-- Import
-- ---------------------------------------------------------------------------

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  cash_book_id uuid not null references public.cash_books (id),
  file_name text not null,
  template_version text not null default 'v1',                   -- IMP-06
  status public.import_status not null default 'UPLOADED',
  row_count int not null default 0,
  valid_count int not null default 0,
  error_count int not null default 0,
  note text,
  committed_at timestamptz,
  committed_by uuid,
  rolled_back_at timestamptz,
  rolled_back_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.imports (id) on delete restrict,
  region_id uuid not null references public.regions (id),
  row_no int not null,
  payload jsonb not null,
  errors jsonb not null default '[]'::jsonb,
  is_valid boolean not null default false,
  cash_entry_id uuid references public.cash_entries (id),
  duplicate_of uuid references public.cash_entries (id),
  created_at timestamptz not null default now()
);

create index import_rows_batch_idx on public.import_rows (import_id, row_no);

-- ---------------------------------------------------------------------------
-- PO Progress
-- ---------------------------------------------------------------------------

create table public.po_progress (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  no_po text not null,
  tgl_po date not null,
  event_code text references public.event_codes (code),
  status_pelaksanaan public.po_status not null default 'PO',     -- POP-02
  tgl_selesai date,
  no_invoice text,
  tgl_invoice date,
  status_pembayaran public.payment_status not null default 'BELUM',
  nilai_po numeric(18, 2),
  tgl_lunas date,
  catatan text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (region_id, no_po)
);

-- ---------------------------------------------------------------------------
-- Lampiran & Audit
-- ---------------------------------------------------------------------------

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  journal_id uuid references public.journals (id),
  cash_entry_id uuid references public.cash_entries (id),
  file_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  action text not null,
  table_name text,
  record_id text,
  region_id uuid,
  before jsonb,
  after jsonb,
  ip text,
  user_agent text,
  note text
);

create index audit_logs_occurred_idx on public.audit_logs (occurred_at desc);
create index audit_logs_region_idx on public.audit_logs (region_id, occurred_at desc);

-- Internal counters (journal numbers, event-code sequences).
create table app.sequences (
  scope text not null,
  key text not null,
  last_value int not null default 0,
  primary key (scope, key)
);

-- Private bucket for bukti (INT-05).
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do nothing;
