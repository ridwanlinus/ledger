-- smoke.sql — dijalankan pada Postgres biasa setelah 00_supabase_stub.sql
-- dan migration 0001..0004. Menguji AKN-01/02, KAS-03/05, EVT-02/03,
-- PJK-02/04/05, INT-01/02/03, ISO-01..07.

\set ON_ERROR_STOP on

create or replace function public.test_assert(p_ok boolean, p_msg text)
returns void
language plpgsql
as $$
begin
  if not p_ok then
    raise exception 'TEST GAGAL: %', p_msg;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'pic.jog@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'pic.pnk@test.local'),
  ('cccccccc-0000-0000-0000-000000000003', 'sysadmin@test.local');

insert into public.users (id, email, full_name, role, region_id, is_active, must_change_password)
select 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'pic.jog@test.local', 'PIC JOG', 'PIC'::public.user_role,
       (select id from public.regions where region_code = 'JOG'), true, false
union all
select 'bbbbbbbb-0000-0000-0000-000000000002'::uuid, 'pic.pnk@test.local', 'PIC PNK', 'PIC'::public.user_role,
       (select id from public.regions where region_code = 'PNK'), true, false
union all
select 'cccccccc-0000-0000-0000-000000000003'::uuid, 'sysadmin@test.local', 'Sysadmin', 'SYSADMIN'::public.user_role,
       null, true, false;

select id as jog from public.regions where region_code = 'JOG' \gset
select id as pnk from public.regions where region_code = 'PNK' \gset
select id as book from public.cash_books where region_id = :'jog'::uuid \gset

-- Variabel yang harus terbaca juga di dalam DO block (psql tidak melakukan
-- substitusi variabel di dalam string dollar-quoted).
create table public.test_vars (key text primary key, val uuid);
grant select on public.test_vars to authenticated;
insert into public.test_vars values ('pnk', :'pnk'::uuid), ('jog', :'jog'::uuid), ('book', :'book'::uuid);

-- Data milik daerah B (harus tak terlihat oleh PIC A)
insert into public.cash_entries (region_id, cash_book_id, entry_date, description, credit, coa_code, status, created_by)
select :'pnk'::uuid, b.id, date '2026-12-03', 'Beban daerah B', 222000, '9-130', 'DRAFT',
       'bbbbbbbb-0000-0000-0000-000000000002'
from public.cash_books b where b.region_id = :'pnk'::uuid;

-- ---------------------------------------------------------------------------
-- Sebagai PIC JOG
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-0000-0000-0000-000000000001', 'role', 'authenticated', 'email', 'pic.jog@test.local')::text,
  false
);

set role authenticated;

-- Buku kas terlihat
select public.test_assert((select count(*) from public.cash_books) = 1, 'PIC harus melihat 1 buku kas');
select public.test_assert((select count(*) from public.regions) = 1, 'PIC harus melihat 1 daerah');

-- 1. Jurnal otomatis dari buku kas
insert into public.cash_entries
  (region_id, cash_book_id, entry_date, no_bukti, description, credit, coa_code, created_by)
values
  (:'jog'::uuid, :'book'::uuid, date '2026-12-05', 'BKK-001', 'Beban listrik site', 111000, '6-210',
   'aaaaaaaa-0000-0000-0000-000000000001')
returning id as e1 \gset

select public.post_cash_entry(:'e1'::uuid) as j1 \gset

select public.test_assert(
  (select status = 'POSTED' from public.cash_entries where id = :'e1'::uuid),
  'entry harus POSTED setelah posting'
);

select public.test_assert(
  (select coalesce(sum(debit), 0) = coalesce(sum(credit), 0) and sum(debit) = 111000
   from public.journal_lines where journal_id = :'j1'::uuid),
  'jurnal harus seimbang 111000 (AKN-01)'
);

select public.test_assert(
  (select count(*) from public.journal_lines where journal_id = :'j1'::uuid and coa_code = '1-112') = 1,
  'jurnal harus memakai akun kas buku (1-112)'
);

-- 2. Penjualan PPN memecah DPP dan PPN ke 2-230 (PJK-02)
insert into public.cash_entries
  (region_id, cash_book_id, entry_date, no_bukti, description, debit, coa_code,
   ppn_flag, ppn_amount, pph_jenis, created_by)
values
  (:'jog'::uuid, :'book'::uuid, date '2026-12-06', 'BKM-001', 'Penjualan event Mayora', 1110000, '4-100',
   'PPN', 110000, 'TIDAK_ADA', 'aaaaaaaa-0000-0000-0000-000000000001')
returning id as e2 \gset

select public.post_cash_entry(:'e2'::uuid) as j2 \gset

select public.test_assert(
  (select credit from public.journal_lines where journal_id = :'j2'::uuid and coa_code = '4-100') = 1000000,
  'DPP penjualan harus 1.000.000'
);
select public.test_assert(
  (select credit from public.journal_lines where journal_id = :'j2'::uuid and coa_code = '2-230') = 110000,
  'PPN keluaran harus masuk 2-230'
);

-- 3. Penjualan tanpa flag PPN ditolak
do $$
declare v_rejected boolean := false;
begin
  begin
    insert into public.cash_entries
      (region_id, cash_book_id, entry_date, description, debit, coa_code, pph_jenis, created_by)
    values
      ((select id from public.regions where region_code = 'JOG'),
       (select id from public.cash_books limit 1),
       date '2026-12-07', 'Tanpa flag PPN', 500000, '4-900', 'TIDAK_ADA',
       'aaaaaaaa-0000-0000-0000-000000000001');
  exception when others then
    v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'TEST GAGAL: penjualan tanpa flag PPN harus ditolak (PJK-02)';
  end if;
end;
$$;

-- 4. PPh tidak lengkap ditolak
do $$
declare v_rejected boolean := false;
begin
  begin
    insert into public.cash_entries
      (region_id, cash_book_id, entry_date, description, credit, coa_code, pph_jenis, created_by)
    values
      ((select id from public.regions where region_code = 'JOG'),
       (select id from public.cash_books limit 1),
       date '2026-12-07', 'PPh tanpa data', 100000, '6-260', 'PPH_23',
       'aaaaaaaa-0000-0000-0000-000000000001');
  exception when others then
    v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'TEST GAGAL: PPh tidak lengkap harus ditolak (PJK-05)';
  end if;
end;
$$;

-- 5. Event code otomatis per principal + daerah (EVT-03)
select (public.create_event_code('M1', 'MF', 'STS', 'Event uji')).code as ev1 \gset
select (public.create_event_code('M1', 'MF', 'STS', 'Event uji 2')).code as ev2 \gset
select (public.create_event_code('IL')).code as ev3 \gset

select public.test_assert(:'ev1' = 'M1-JOG-0001', 'kode event pertama harus M1-JOG-0001');
select public.test_assert(:'ev2' = 'M1-JOG-0002', 'kode event kedua harus M1-JOG-0002');
select public.test_assert(:'ev3' = 'IL-JOG-0001', 'sequence harus per principal');

-- 6. Kode event daerah lain ditolak
do $$
declare v_rejected boolean := false;
begin
  begin
    perform public.create_event_code('M1', null, null, null,
      (select val from public.test_vars where key = 'pnk'));
  exception when others then
    if position('AKSES_DITOLAK' in sqlerrm) > 0 then
      v_rejected := true;
    else
      raise;
    end if;
  end;
  if not v_rejected then
    raise exception 'TEST GAGAL: PIC tidak boleh membuat kode event daerah lain (ISO-03)';
  end if;
end;
$$;

-- 7. Void membuat jurnal balik dan menihilkan efek (INT-02)
select public.void_cash_entry(:'e1'::uuid, 'Salah input beban') as v1 \gset

select public.test_assert(
  (select status = 'VOID' from public.cash_entries where id = :'e1'::uuid),
  'entry harus VOID'
);
select public.test_assert(
  (select coalesce(sum(debit) - sum(credit), 0) = 0
   from public.journal_lines where journal_id in (:'j1'::uuid, :'v1'::uuid)),
  'jurnal asli + jurnal balik harus nol'
);
select public.test_assert(
  (select count(*) from public.journal_lines where journal_id = :'v1'::uuid) = 2,
  'jurnal balik harus menyalin 2 baris'
);

-- 8. Isolasi data (ISO-07)
select public.test_assert(
  (select count(*) from public.cash_entries where region_id = :'pnk'::uuid) = 0,
  'PIC JOG tidak boleh membaca entry PNK'
);
select public.test_assert(
  (select count(*) from public.journal_lines where region_id = :'pnk'::uuid) = 0,
  'PIC JOG tidak boleh membaca jurnal PNK'
);
select public.test_assert(
  coalesce((select sum(ending) from public.report_trial_balance(:'pnk'::uuid, 2026, 12) where coa_code = '4-100'), 0) = -1000000,
  'laporan harus mengabaikan p_region daerah lain (ISO-02)'
);
select public.test_assert(
  not has_table_privilege(current_user, 'public.cash_entries', 'DELETE'),
  'authenticated tidak boleh punya hak DELETE (INT-01)'
);

-- ---------------------------------------------------------------------------
-- Sebagai SYSADMIN: kunci periode
-- ---------------------------------------------------------------------------

reset role;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'cccccccc-0000-0000-0000-000000000003', 'role', 'authenticated', 'email', 'sysadmin@test.local')::text,
  false
);
set role authenticated;

select public.set_period_status(2026, 12, :'jog'::uuid, 'LOCKED', 'Tutup buku uji');

-- PIC mencoba input pada periode terkunci
reset role;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-0000-0000-0000-000000000001', 'role', 'authenticated')::text,
  false
);
set role authenticated;

do $$
declare v_rejected boolean := false;
begin
  begin
    insert into public.cash_entries
      (region_id, cash_book_id, entry_date, description, credit, coa_code, created_by)
    values
      ((select id from public.regions where region_code = 'JOG'),
       (select id from public.cash_books limit 1),
       date '2026-12-20', 'Setelah tutup buku', 10000, '6-210',
       'aaaaaaaa-0000-0000-0000-000000000001');
  exception when others then
    if position('TERKUNCI' in sqlerrm) > 0 then
      v_rejected := true;
    else
      raise;
    end if;
  end;
  if not v_rejected then
    raise exception 'TEST GAGAL: periode terkunci harus menolak input (AKN-02)';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sebagai POSTGRES: integritas master & audit
-- ---------------------------------------------------------------------------

reset role;

do $$
declare v_rejected boolean := false;
begin
  begin
    update public.coa set code = '6-999' where code = '6-210';
  exception when others then
    if position('IMMUTABLE' in sqlerrm) > 0 then
      v_rejected := true;
    else
      raise;
    end if;
  end;
  if not v_rejected then
    raise exception 'TEST GAGAL: kode COA harus immutable (COA-02)';
  end if;
end;
$$;

select public.test_assert(
  (select count(*) from public.audit_logs where table_name = 'cash_entries') > 0,
  'audit log transaksi harus terisi (INT-03)'
);
select public.test_assert(
  (select count(*) from public.audit_logs where table_name = 'periods') > 0,
  'audit log kunci periode harus terisi (INT-04)'
);

-- Idempotensi seed (TEK-09)
select count(*) as coa_count from public.coa \gset
\i supabase/migrations/0004_seed_master.sql
select public.test_assert(
  (select count(*) from public.coa) = :coa_count,
  'seed COA harus idempotent'
);

select 'SMOKE OK' as result;
