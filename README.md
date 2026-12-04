# PK Ledger — SaaS General Ledger Multi-Daerah

Aplikasi buku besar multi-company untuk 21 daerah PT. PK, dibangun mengikuti `rule.md`
(sumber: `PK Obeservasi 17Nov2026.xlsx`, sheet `COA`/`COA NL`). Satu daerah = satu tenant,
dengan isolasi data dipaksa di database (Postgres RLS), bukan hanya di UI.

**Stack:** Next.js 15 (App Router, Server Actions) · TypeScript · Tailwind CSS v4 ·
Supabase (Postgres + Auth + Storage) · ExcelJS.

---

## 1. Yang sudah ada

| Modul | Isi |
|---|---|
| Autentikasi | Login tanpa registrasi mandiri, wajib ganti password di login pertama, 2FA TOTP wajib untuk Sysadmin, sesi via cookie SSR |
| Pengguna | Sysadmin membuat/menonaktifkan/mereset password; tepat 1 PIC aktif per daerah |
| Buku Kas | Input per daerah per akun kas/bank, saldo berjalan dihitung server, draft → posting, void dengan jurnal balik, lampiran privat |
| Jurnal | Double-entry otomatis, nomor jurnal berurutan per daerah/bulan, jurnal balik untuk koreksi |
| Laporan | Neraca Lajur, Neraca, Rugi Laba, Buku Besar, ekspor Excel |
| Pajak | Flag PPN/NON_PPN wajib, PPh eksplisit, rekap PPN & PPh per masa, Rekonsiliasi Fiskal, register faktur pajak/bukti potong |
| Import | Template Excel berversi, upload → validasi per baris → commit → rollback |
| PO Progress | Alur status berurutan, status pembayaran, laporan ringkas |
| Master | COA (PIC read-only), klasifikasi NL, principal, kode event otomatis, parameter pajak berversi, buku kas |
| Admin | Kunci/buka periode per daerah atau global, audit log append-only |

**Aturan yang ditegakkan di database**, bukan hanya di aplikasi:

- `ISO-01/03` — RLS pada semua tabel tenant; `app.region_id()` diambil dari tabel `users`
  berdasarkan `auth.uid()`, tidak pernah dari body/query/path (`ISO-02`).
- `AKN-01` — jurnal wajib seimbang; constraint trigger menolak jurnal kosong/tidak seimbang.
- `AKN-02` — trigger menolak jurnal & input pada periode `LOCKED`.
- `KAS-03/04` — posting hanya lewat RPC `post_cash_entry` (SECURITY DEFINER) yang memvalidasi
  akun posting aktif dan membuat pasangan debit/kredit.
- `PJK-02/04/05` — penjualan wajib flag PPN; PPN memecah DPP ke akun `PPN_KELUARAN` (2-230);
  PPh wajib arah, DPP, tarif, jumlah, bukti potong, masa.
- `EVT-02/03/04/09` — segmen lokasi wajib sama dengan `region_code`; nomor urut dari sequence;
  kode void tidak bisa diaktifkan lagi; **format kode adalah konfigurasi**
  (`tax_parameters.EVENT_CODE_PATTERN` / `EVENT_CODE_TEMPLATE`).
- `INT-01/02` — tidak ada hak `DELETE` untuk `authenticated`; edit hanya saat `DRAFT`;
  koreksi lewat void/jurnal balik dengan alasan wajib.
- `INT-03/04` — trigger audit pada tabel inti + audit aplikasi (login, ekspor, import, reset password).
- `INT-05` — bucket `attachments` privat, path `{region_id}/{journal_id}/…`, akses via signed URL 60 detik.
- `COA-02` — kode akun immutable (trigger), akun dipakai hanya dinonaktifkan.

---

## 2. Setup

### 2.1 Buat project Supabase

1. Buat project di [supabase.com](https://supabase.com).
2. Buka **SQL Editor**, jalankan berurutan:
   - `supabase/migrations/0001_schema.sql`
   - `supabase/migrations/0002_rls.sql`
   - `supabase/migrations/0003_functions.sql`
   - `supabase/migrations/0004_seed_master.sql`
3. Salin `.env.example` → `.env.local`, isi dari **Project Settings → API**:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   Service role key hanya untuk server; jangan pernah dipakai di browser.

> `0004_seed_master.sql` di-generate oleh `scripts/generate_coa_seed.py` dari Excel.
> Jalankan ulang skrip itu bila sumber COA berubah; hasilnya idempotent.

### 2.2 Pengaturan Auth (wajib, sesuai ROL-01/05)

Di **Authentication → Providers / Settings**:

- **Matikan** “Allow new users to sign up” — tidak ada registrasi mandiri.
- Minimum password length **12**; aktifkan requirement huruf besar/kecil/angka
  (aplikasi juga memvalidasi).
- **MFA TOTP aktif** (default). Sysadmin dipaksa mendaftar authenticator sebelum bisa memakai aplikasi.
- JWT expiry ±1 jam; aktifkan refresh token rotation. Untuk timeout sesi, atur
  *inactivity timeout* sesuai kebijakan (Supabase menangani rate limit login bawaan).
- Email konfirmasi tidak diperlukan karena akun dibuat Sysadmin dengan `email_confirm: true`.

### 2.3 Akun awal

```bash
npm install
# isi SEED_SYSADMIN_EMAILS, SEED_SYSADMIN_PASSWORD di .env.local
npm run seed:users
npm run dev
```

Login sebagai Sysadmin → ganti password → daftarkan 2FA → buat PIC di menu **Pengguna**.

Opsional untuk uji isolasi: isi juga `SEED_PIC_EMAIL`, `SEED_PIC_PASSWORD`,
`SEED_PIC_REGION` (mis. `JOG`).

### 2.4 Struktur

```
app/
  (app)/                 area login: dasbor, buku kas, jurnal, laporan, pajak, import, master, admin
  login | change-password | mfa
  api/export             ekspor Excel (NL, Neraca, RL, Buku Besar, Buku Kas, Jurnal, PPN, PPh, PO, COA)
  api/import/template    template import berversi
lib/
  actions/               server actions (validasi + audit)
  supabase/              client server/browser/admin + middleware
  reports.ts             rollup COA, ringkasan neraca/laba rugi
  report-data.ts         pembungkus RPC laporan
supabase/
  migrations/            skema, RLS, fungsi, seed (idempotent)
  tests/                 stub Supabase + smoke test SQL
scripts/
  generate_coa_seed.py   generator seed COA dari Excel (koreksi COA-09)
  seed-users.mjs         bootstrap akun lewat admin API
  test-db.sh             jalankan migration + smoke test di Postgres lokal
```

---

## 3. Verifikasi

```bash
npm run typecheck     # lolos
npm run build         # lolos (25 route)
npm run test:db       # butuh binari PostgreSQL lokal; tidak butuh Docker
```

`npm run test:db` membuat cluster sementara, menjalankan stub Supabase, keempat migration,
lalu `supabase/tests/smoke.sql` yang memeriksa:

- posting buku kas → jurnal seimbang, akun kas benar;
- penjualan PPN memecah DPP 1.000.000 + PPN 110.000 ke 2-230;
- penjualan tanpa flag PPN ditolak; PPh tidak lengkap ditolak;
- kode event otomatis `M1-JOG-0001`, `M1-JOG-0002`, `IL-JOG-0001`;
- PIC tidak bisa membuat kode event daerah lain;
- void membuat jurnal balik yang menihilkan efek;
- PIC JOG tidak bisa membaca/menulis data PNK, dan `report_trial_balance('PNK', …)`
  tetap mengembalikan data JOG (ISO-06/07);
- periode terkunci menolak input baru;
- kode COA tidak bisa diubah; audit terisi; seed idempotent (151 akun).

**Belum diverifikasi:** alur Supabase Auth/MFA/Storage yang sebenarnya dan tampilan di browser,
karena tidak ada project Supabase pada lingkungan pengembangan ini. Jalankan setup di atas dan
periksa login, 2FA, unggah lampiran, serta ekspor sebelum go-live.

---

## 4. Keputusan atas pertanyaan terbuka (`TBD`)

| ID | Keputusan implementasi |
|---|---|
| TBD-1 | 8 daerah berkode (`JOG PNK MLG SUB JKT BDO SRG SOC`) di-seed aktif; 13 lainnya placeholder nonaktif **tanpa** `region_code`. Tambahkan kode lewat **Pengaturan** saat daftar resmi tersedia. Daerah tanpa kode tidak bisa membuat kode event/buku kas. |
| TBD-2 | `MF`/`PB`/`MG` disimpan sebagai atribut `sales_type` pada kode event, tidak dimasukkan ke segmen kode (format belum menyediakan tempat). |
| TBD-3 | Format kode event = konfigurasi `EVENT_CODE_PATTERN` + `EVENT_CODE_TEMPLATE` (EVT-09). Urutan `M1..M3 → 1-121..1-123` mengikuti asumsi yang diminta. |
| TBD-4 | Tiap daerah menyimpan `tax_id` (16 digit) + `nitku`; konsolidasi menjumlahkan tanpa eliminasi (AKN-04). Bila daerah adalah cabang, faktur tetap di PT induk — datanya sudah tersedia per daerah. |
| TBD-5 | Tabel `coa_classification` lengkap (NR/RL). Pemetaan akun → klasifikasi bersifat sementara dan dapat diubah Sysadmin di menu COA. |
| TBD-6 | Tidak ada peran read-only. Dasbor konsolidasi hanya Sysadmin. |
| TBD-7 | Sysadmin dapat melihat semua daerah, membuat jurnal balik, dan menginput lewat daerah yang dipilih; semua tercatat di audit log. |
| TBD-8 | Saldo kas negatif **diizinkan** tetapi ditandai merah dan dihitung di dasbor. |
| TBD-9 | NPWP/NITKU boleh kosong; bila diisi wajib 16 digit. Placeholder tersedia di Pengaturan. |
| TBD-10 | Nama Sysadmin tidak di-hardcode; berasal dari tabel `users`. |
| TBD-11 | Setiap daerah mendapat buku `Kas Site` (1-112). Akun bank (1-113…1-118) dapat ditambahkan Sysadmin sebagai buku kas daerah. |
| TBD-12 | Tidak ada PIC cadangan; unique index menjaga satu PIC aktif per daerah. |
| TBD-13 | Semua akun `fiscal_treatment = PERLU_TELAAH`. Akun pajak usulan (`1-151`, `1-152`, `1-160`, `2-270`) **belum** di-seed karena menunggu persetujuan. |
| TBD-14 | Ekspor berupa Excel rekap siap diolah; format khusus Coretax belum ditetapkan. |

### Penyesuaian COA (COA-09) yang diterapkan

1. `2-100 Laba Tahun Berjalan 2026` dipindah ke `3-030 Laba Tahun Berjalan`
   (karena `2-100` = Hutang).
2. Duplikat `3-000` dipecah: `3-000 Modal` (header), `3-010 Laba yang Ditahan`,
   `3-025 Laba Tahun 2025`, `3-030 Laba Tahun Berjalan`.
3. Saldo normal terbalik diperbaiki: `6-3xx`, `6-4xx`, `6-5xx`, `9-xxx` → Debit;
   `8-1xx` → Kredit.
4. Flag posting hilang dilengkapi (`1-119`, `1-131`, `5-130`–`5-150`, `5-220`, `5-330`)
   dan `1-141`–`1-143` diambil dari sheet `COA NL`.
5. Nama ganda/kosong dibereskan (`6-350` / `6-520`, `5-390`).
6. Typo diperbaiki tanpa mengubah kode (`Inventaris`, `Depresiasi`, `Entertainment`,
   `1-127 PT Dua Kelinci`).
7. Baris kosong berflag setelah `6-290` dihapus.

Header tidak dapat diposting (`level` H1/H2/H3), akun kontra `(ya)` ditandai `is_contra`
dengan saldo normal berlawanan induk.

---

## 5. Batasan yang perlu diketahui

- **PPN masukan**: pemecahan DPP otomatis hanya berjalan bila ada akun aktif bertipe
  `PPN_MASUKAN`. Akun `1-160` masih menunggu persetujuan (COA-11/TBD-13), sehingga pembelian
  ber-PPN saat ini dijurnal bruto dan nilai PPN tetap tersimpan di transaksi.
- **Jurnal manual**: belum ada form jurnal manual. Sesuai KAS-01, input utama adalah Buku Kas
  dan Import; koreksi dilakukan dengan jurnal balik.
- **PDF**: belum ada; ekspor tersedia dalam Excel.
- **Tutup buku**: laba tahun berjalan dihitung otomatis di Neraca (akun 4–9 belum ditutup ke 3-030).
- **Timeout sesi & rate limit** login dikonfigurasi di dashboard Supabase, bukan di kode.
- **Lampiran**: belum ada pemindaian virus; tipe file dan ukuran (10 MB) dibatasi.
- Dasbor konsolidasi menampilkan total, laba rugi, dan ringkasan PO; tabel laba per daerah
  belum dibuat.

---

## 6. Deployment

- Vercel/Node: set ketiga environment variable, deploy seperti Next.js biasa.
- Supabase: migration dijalankan sekali per project. Untuk perubahan skema berikutnya,
  tambahkan file `0005_*.sql` — jangan mengubah migration yang sudah diterapkan.
- Pastikan `SUPABASE_SERVICE_ROLE_KEY` hanya ada di server (bukan `NEXT_PUBLIC_*`).
- Backup harian & uji restore (TEK-07) merupakan tugas operasional Supabase; aktifkan PITR
  bila paket mendukung.
