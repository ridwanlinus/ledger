#!/usr/bin/env python3
"""
Generates supabase/migrations/0004_seed_master.sql from the observed COA.

Source: PK Obeservasi 17Nov2026.xlsx, sheets "COA" and "COA NL" (COA NL is more
complete). COA-09 corrections are applied explicitly below so the SQL stays
auditable:

  1. "2-100 Laba Tahun Berjalan 2026" moved out of group 2 (2-100 is Hutang)
     -> 3-030 Laba Tahun Berjalan.
  2. duplicate 3-000 resolved: 3-000 Modal (header), 3-010 Laba yang Ditahan.
  3. reversed normal balances corrected (6-3xx/6-4xx/6-5xx/9-xxx -> D,
     8-1xx -> K).
  4. missing posting flags added (1-119, 1-131, 5-130..5-150, 5-220, 5-330);
     1-141..1-143 taken from "COA NL".
  5. duplicate/empty names fixed (6-350 / 6-520, 5-390).
  6. typos fixed without changing codes ("Invnetaris", "Depreasiasi",
     "Enterteinment", 1-127 "PT Dua Kelinci").
  7. blank row after 6-290 dropped.

COA-02 codes are immutable once used; every change above happened before the
first seed.
"""

from pathlib import Path

REPORT_NR = "NR"
REPORT_RL = "RL"

# (code, name, level, parent, report, normal_balance, is_posting, is_contra,
#  classification group, classification subgroup, tax_type)
COA = [
    ("1-000", "AKTIVA", "H1", None, REPORT_NR, "D", False, False, None, None, None),
    ("1-100", "Aktiva Lancar", "H2", "1-000", REPORT_NR, "D", False, False, None, None, None),
    ("1-110", "Kas Bank", "H3", "1-100", REPORT_NR, "D", False, False, None, None, None),
    ("1-111", "Kas HO", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-112", "Kas Site", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-113", "Bank Mandiri 1", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-114", "Bank Mandiri 2", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-115", "Bank Mandiri 3", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-116", "Bank BCA 1", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-117", "Bank BCA 2", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-118", "Hibank", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    # COA-09 #4: flag missing in sheet "COA" -> posting (deposit is an asset)
    ("1-119", "Deposit Jaminan", "POSTING", "1-110", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-120", "Piutang", "H3", "1-100", REPORT_NR, "D", False, False, None, None, None),
    ("1-121", "PT Mayora 1", "POSTING", "1-120", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-122", "PT Mayora 2", "POSTING", "1-120", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-123", "PT Mayora 3", "POSTING", "1-120", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-124", "PT Indolacto", "POSTING", "1-120", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-125", "PT Sukanda Jaya", "POSTING", "1-120", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-126", "PT Blackmore", "POSTING", "1-120", REPORT_NR, "D", True, False, "A", "AL", None),
    # COA-09 #6: "2 Klinci" -> PT Dua Kelinci (code unchanged)
    ("1-127", "PT Dua Kelinci", "POSTING", "1-120", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-130", "Persediaan", "H3", "1-100", REPORT_NR, "D", False, False, None, None, None),
    # COA-09 #4: level column said "ya" but X column was empty
    ("1-131", "Produk Sisa", "POSTING", "1-130", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-140", "Biaya Sewa Dibayar di Muka", "H3", "1-100", REPORT_NR, "D", False, False, None, None, None),
    # 1-141..1-143 only exist in "COA NL" (COA-09 #4)
    ("1-141", "Biaya Sewa Kendaraan", "POSTING", "1-140", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-142", "Biaya Sewa Space", "POSTING", "1-140", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-143", "Biaya Sewa Lain", "POSTING", "1-140", REPORT_NR, "D", True, False, "A", "AL", None),
    ("1-150", "PPh 23 Dibayar di Muka", "POSTING", "1-100", REPORT_NR, "D", True, False, "A", "AL", "PPH23_DIMUKA"),
    ("1-200", "Aktiva Tetap (Stock Taking)", "H2", "1-000", REPORT_NR, "D", False, False, None, None, None),
    ("1-210", "Aktiva Tetap Harga Perolehan", "H3", "1-200", REPORT_NR, "D", False, False, None, None, None),
    ("1-211", "Tanah", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-212", "Gedung", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-213", "Mesin", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-214", "Peralatan Mesin", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-215", "Kendaraan", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-216", "Peralatan Kantor", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-217", "Komputer", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-218", "Perlengkapan Kantor", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-219", "Perabot Inventaris", "POSTING", "1-210", REPORT_NR, "D", True, False, "A", "AT", None),
    ("1-230", "Akumulasi Penyusutan", "H3", "1-200", REPORT_NR, "K", False, False, None, None, None),
    ("1-231", "Tanah", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-232", "Gedung", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-233", "Mesin", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-234", "Peralatan Mesin", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-235", "Kendaraan", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-236", "Peralatan Kantor", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-237", "Komputer", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-238", "Perlengkapan Kantor", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-239", "Perabot Inventaris", "POSTING", "1-230", REPORT_NR, "K", True, True, "A", "AT", None),
    ("1-300", "Aktiva Lain", "H2", "1-000", REPORT_NR, "D", False, False, None, None, None),
    ("1-310", "Biaya yang Ditangguhkan", "POSTING", "1-300", REPORT_NR, "D", True, False, "A", "ALL", None),
    ("1-320", "Konstruksi dalam Progress", "POSTING", "1-300", REPORT_NR, "D", True, False, "A", "ALL", None),
    ("2-000", "PASIVA", "H1", None, REPORT_NR, "K", False, False, None, None, None),
    ("2-100", "Hutang", "H2", "2-000", REPORT_NR, "K", False, False, None, None, None),
    ("2-200", "Hutang Lancar", "H3", "2-100", REPORT_NR, "K", False, False, None, None, None),
    ("2-210", "Pendapatan DD", "POSTING", "2-200", REPORT_NR, "K", True, False, "H", "HL", None),
    ("2-220", "Hutang yang Masih Harus Dibayar", "POSTING", "2-200", REPORT_NR, "K", True, False, "H", "HL", None),
    ("2-230", "Hutang Pajak PPN", "POSTING", "2-200", REPORT_NR, "K", True, False, "H", "HL", "PPN_KELUARAN"),
    ("2-240", "Hutang Pajak PPh 21", "POSTING", "2-200", REPORT_NR, "K", True, False, "H", "HL", "PPH21"),
    ("2-250", "Hutang Pajak PPh 23", "POSTING", "2-200", REPORT_NR, "K", True, False, "H", "HL", "PPH23_HUTANG"),
    ("2-260", "Hutang Pajak PPh Badan", "POSTING", "2-200", REPORT_NR, "K", True, False, "H", "HL", "PPH_BADAN_HUTANG"),
    ("2-300", "Hutang Jangka Panjang", "H3", "2-100", REPORT_NR, "K", False, False, None, None, None),
    ("2-310", "Bank Loan", "POSTING", "2-300", REPORT_NR, "K", True, False, "H", "HJP", None),
    ("2-330", "Leasing Mobil", "POSTING", "2-300", REPORT_NR, "K", True, False, "H", "HJP", None),
    ("2-350", "Leasing Motor", "POSTING", "2-300", REPORT_NR, "K", True, False, "H", "HJP", None),
    # COA-09 #1/#2: 3-000 kept for Modal; laba accounts moved into 3-xxx (COA-07)
    ("3-000", "Modal", "H2", None, REPORT_NR, "K", False, False, None, None, None),
    ("3-010", "Laba yang Ditahan", "POSTING", "3-000", REPORT_NR, "K", True, False, "M", "LDT", None),
    ("3-025", "Laba Tahun 2025", "POSTING", "3-000", REPORT_NR, "K", True, False, "M", "LDT", None),
    ("3-030", "Laba Tahun Berjalan", "POSTING", "3-000", REPORT_NR, "K", True, False, "M", "LTI", None),
    ("4-000", "Penjualan", "H1", None, REPORT_RL, "K", False, False, None, None, None),
    ("4-100", "Penjualan PPN", "POSTING", "4-000", REPORT_RL, "K", True, False, "S", "PPN", None),
    ("4-900", "Penjualan Non PPN", "POSTING", "4-000", REPORT_RL, "K", True, False, "S", "NON", None),
    ("5-000", "HPP", "H2", None, REPORT_RL, "D", False, False, None, None, None),
    ("5-100", "By Langsung Event", "H3", "5-000", REPORT_RL, "D", False, False, None, None, None),
    ("5-110", "Dekorasi", "POSTING", "5-100", REPORT_RL, "D", True, False, "HPP", "BB", None),
    ("5-120", "Sewa Mobil Motor", "POSTING", "5-100", REPORT_RL, "D", True, False, "HPP", "BB", None),
    # COA-09 #4: missing flags in "COA" -> posting
    ("5-130", "Sewa Space", "POSTING", "5-100", REPORT_RL, "D", True, False, "HPP", "BB", None),
    ("5-140", "Sewa Lainnya (Perlengkapan Genset dll)", "POSTING", "5-100", REPORT_RL, "D", True, False, "HPP", "BB", None),
    ("5-150", "Media Promosi Periklanan", "POSTING", "5-100", REPORT_RL, "D", True, False, "HPP", "BB", None),
    ("5-200", "Upah", "H3", "5-000", REPORT_RL, "D", False, False, None, None, None),
    ("5-210", "Upah", "POSTING", "5-200", REPORT_RL, "D", True, False, "HPP", "UPAH", None),
    ("5-220", "Insentif, Uang Lembur", "POSTING", "5-200", REPORT_RL, "D", True, False, "HPP", "UPAH", None),
    ("5-230", "Uang Makan", "POSTING", "5-200", REPORT_RL, "D", True, False, "HPP", "UPAH", None),
    ("5-240", "Uang Transport", "POSTING", "5-200", REPORT_RL, "D", True, False, "HPP", "UPAH", None),
    ("5-250", "BPJS", "POSTING", "5-200", REPORT_RL, "D", True, False, "HPP", "UPAH", None),
    ("5-260", "Seragam", "POSTING", "5-200", REPORT_RL, "D", True, False, "HPP", "UPAH", None),
    # 5-300 was flagged "ya" in "COA" but is a header (has children) -> not posting
    ("5-300", "Over Head", "H3", "5-000", REPORT_RL, "D", False, False, None, None, None),
    ("5-310", "Depresiasi", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    ("5-320", "BBM", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    ("5-330", "Transportasi", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    ("5-340", "Akomodasi", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    ("5-350", "Keamanan", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    ("5-360", "PLN Site", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    ("5-370", "Survey Lapangan", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    ("5-380", "Penunjang 1 : ATK", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    # COA-09 #5: name was empty
    ("5-390", "Penunjang 2 : Lain-lain", "POSTING", "5-300", REPORT_RL, "D", True, False, "HPP", "OH", None),
    ("6-000", "B. Admin", "H2", None, REPORT_RL, "D", False, False, None, None, None),
    ("6-100", "Biaya Karyawan", "H3", "6-000", REPORT_RL, "D", False, False, None, None, None),
    ("6-110", "Gaji Staff 30", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-120", "Over Time", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-130", "THR", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-140", "Bonus", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-150", "BPJS", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-160", "Makan Minum", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-170", "Seragam", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-180", "Pengobatan", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-190", "Lain By Karyawan", "POSTING", "6-100", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-200", "Biaya Operasional", "H3", "6-000", REPORT_RL, "D", False, False, None, None, None),
    ("6-210", "By Op Kantor", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-220", "By Wifi, PLN & Air", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-230", "By Perlengkapan ATK", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-240", "By Trans Akomodasi Dinas BBM & Tol", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-250", "By Pengiriman", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-260", "By Legalitas, Notaris, Konsultan", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-270", "By Kendaraan (Rawat, Service)", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-280", "By Gedung (Rawat, Renovasi Kecil)", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-290", "By Lain OP Kantor", "POSTING", "6-200", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-300", "By Sales Marketing", "H3", "6-000", REPORT_RL, "D", False, False, None, None, None),
    # COA-09 #3: normal balance was reversed in the sheet -> D
    ("6-310", "By Survey & Observasi", "POSTING", "6-300", REPORT_RL, "D", True, False, "P", None, None),
    ("6-320", "By Fee Komisi", "POSTING", "6-300", REPORT_RL, "D", True, False, "P", None, None),
    ("6-330", "By Pemasaran Iklan", "POSTING", "6-300", REPORT_RL, "D", True, False, "P", None, None),
    ("6-340", "By Promosi", "POSTING", "6-300", REPORT_RL, "D", True, False, "P", None, None),
    # COA-09 #5/#6: duplicate "Entertainment" names made distinguishable
    ("6-350", "By Entertainment", "POSTING", "6-300", REPORT_RL, "D", True, False, "P", None, None),
    ("6-360", "By Koordinasi Taktis LSM", "POSTING", "6-300", REPORT_RL, "D", True, False, "P", None, None),
    ("6-400", "By Depresiasi", "H3", "6-000", REPORT_RL, "D", False, False, None, None, None),
    ("6-410", "Tanah", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-420", "Gedung", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-430", "Mesin", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-440", "Peralatan Mesin", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-450", "Kendaraan", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-460", "Peralatan Kantor", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-470", "Komputer", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-480", "Perlengkapan Kantor", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-490", "Perabot Inventaris", "POSTING", "6-400", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-500", "By Lain", "H3", "6-000", REPORT_RL, "D", False, False, None, None, None),
    ("6-510", "By Admin Bank & Materai", "POSTING", "6-500", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-520", "By Entertainment Lain", "POSTING", "6-500", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-530", "By Sumbangan", "POSTING", "6-500", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-540", "By Sedekah", "POSTING", "6-500", REPORT_RL, "D", True, False, "ADM", None, None),
    ("6-550", "By Lingkungan RT", "POSTING", "6-500", REPORT_RL, "D", True, False, "ADM", None, None),
    ("8-100", "Pendapatan Lain Non Operasional", "H3", None, REPORT_RL, "K", False, False, None, None, None),
    # COA-09 #3: 8-1xx normal balance corrected to K
    ("8-110", "Jasa Giro net Pajak Jasa Giro", "POSTING", "8-100", REPORT_RL, "K", True, False, "PLL", None, None),
    ("8-120", "Pendapatan Lain", "POSTING", "8-100", REPORT_RL, "K", True, False, "PLL", None, None),
    ("8-130", "Selisih Kas Tambah", "POSTING", "8-100", REPORT_RL, "K", True, False, "PLL", None, None),
    ("9-100", "By Lain Lain Non Operasional", "H3", None, REPORT_RL, "D", False, False, None, None, None),
    ("9-110", "By Bunga Bank", "POSTING", "9-100", REPORT_RL, "D", True, False, "BLL", None, None),
    ("9-120", "By Bunga Leasing", "POSTING", "9-100", REPORT_RL, "D", True, False, "BLL", None, None),
    ("9-130", "Selisih Kas Kurang", "POSTING", "9-100", REPORT_RL, "D", True, False, "BLL", None, None),
    ("9-210", "By Pajak PBB", "POSTING", "9-100", REPORT_RL, "D", True, False, "BLL", None, "PBB"),
    ("9-220", "By Pajak Final", "POSTING", "9-100", REPORT_RL, "D", True, False, "BLL", None, "PPH_FINAL_BEBAN"),
    ("9-230", "By Pajak Denda", "POSTING", "9-100", REPORT_RL, "D", True, False, "BLL", None, "DENDA_PAJAK"),
    ("9-900", "Pajak Badan thn", "POSTING", "9-100", REPORT_RL, "D", True, False, "BLL", None, "PPH_BADAN_BEBAN"),
]

# COA-08 reference codes (sheet "COA NL"). Mapping account -> code is TBD-5.
CLASSIFICATIONS = [
    ("NR", "A", None, "Aset", 1),
    ("NR", "A", "AL", "Aset Lancar", 2),
    ("NR", "A", "AT", "Aset Tetap", 3),
    ("NR", "A", "ALL", "Aset Lain-lain", 4),
    ("NR", "H", None, "Hutang", 10),
    ("NR", "H", "HL", "Hutang Lancar", 11),
    ("NR", "H", "HJP", "Hutang Jangka Panjang", 12),
    ("NR", "M", None, "Modal", 20),
    ("NR", "M", "M", "Modal", 21),
    ("NR", "M", "LDT", "Laba Ditahan", 22),
    ("NR", "M", "LTI", "Laba Tahun Ini", 23),
    ("RL", "S", None, "Penjualan", 30),
    ("RL", "S", "PPN", "Penjualan PPN", 31),
    ("RL", "S", "NON", "Penjualan Non PPN", 32),
    ("RL", "HPP", None, "Harga Pokok Penjualan", 40),
    ("RL", "HPP", "BB", "Bahan Baku / By Langsung", 41),
    ("RL", "HPP", "UPAH", "Upah", 42),
    ("RL", "HPP", "OH", "Over Head", 43),
    ("RL", "HPP", "LGS", "Langsung", 44),
    ("RL", "HPP", "NON LGS", "Non Langsung", 45),
    ("RL", "ADM", None, "Biaya Administrasi", 50),
    ("RL", "P", None, "Biaya Pemasaran", 51),
    ("RL", "PLL", None, "Pendapatan Lain-lain", 60),
    ("RL", "BLL", None, "Biaya Lain-lain", 61),
]

# EVT-06: satu kode PT = satu akun piutang (urutan M1..M3 masih asumsi, TBD-3)
PRINCIPALS = [
    ("M1", "PT Mayora 1", "1-121"),
    ("M2", "PT Mayora 2", "1-122"),
    ("M3", "PT Mayora 3", "1-123"),
    ("IL", "PT Indolacto", "1-124"),
    ("SJ", "PT Sukanda Jaya", "1-125"),
    ("BM", "PT Blackmore", "1-126"),
    ("DK", "PT Dua Kelinci", "1-127"),
]

# TBD-1: brief says 21 regions, only 8 codes are known.
REGIONS = [
    ("JOG", "Daerah Yogyakarta"),
    ("PNK", "Daerah Pontianak"),
    ("MLG", "Daerah Malang"),
    ("SUB", "Daerah Surabaya"),
    ("JKT", "Daerah Jakarta"),
    ("BDO", "Daerah Bandung"),
    ("SRG", "Daerah Semarang"),
    ("SOC", "Daerah Solo"),
]


def q(value):
    if value is None:
        return "null::text"
    return "'" + str(value).replace("'", "''") + "'"


def main():
    out = []
    out.append("-- 0004_seed_master.sql — GENERATED by scripts/generate_coa_seed.py")
    out.append("-- Sumber: PK Obeservasi 17Nov2026.xlsx (sheet COA, COA NL) + koreksi COA-09.")
    out.append("-- Idempotent (TEK-09). Jalankan setelah 0001..0003.")
    out.append("")

    # --- klasifikasi NL ---
    out.append("-- COA-08: kode klasifikasi Neraca Lajur")
    out.append(
        "insert into public.coa_classification (report, group_code, subgroup_code, label, sort_order)"
    )
    values = ",\n  ".join(
        f"('{r}'::public.report_type, {q(g)}, {q(s)}, {q(lbl)}, {order})"
        for r, g, s, lbl, order in CLASSIFICATIONS
    )
    out.append(
        "select v.report, v.group_code, v.subgroup_code, v.label, v.sort_order\n"
        "from (values\n  " + values + "\n) as v(report, group_code, subgroup_code, label, sort_order)\n"
        "where not exists (\n"
        "  select 1 from public.coa_classification c\n"
        "  where c.report = v.report and c.group_code = v.group_code\n"
        "    and c.subgroup_code is not distinct from v.subgroup_code\n"
        ");"
    )
    out.append("")

    # --- COA, insert tanpa parent lalu update parent (hindari urutan FK) ---
    out.append("-- COA-01/02/03/09: COA global baku")
    out.append(
        "with data(code, name, level, parent_code, report, normal_balance, is_posting, is_contra,\n"
        "          class_report, class_group, class_sub, tax_type) as (\n  values"
    )
    rows = []
    for (code, name, level, parent, report, normal, posting, contra, cg, cs, tax) in COA:
        rows.append(
            "    ("
            + ", ".join(
                [
                    q(code),
                    q(name),
                    q(level),
                    q(parent),
                    f"'{report}'::public.report_type",
                    f"'{normal}'::public.normal_balance",
                    "true" if posting else "false",
                    "true" if contra else "false",
                    f"'{report}'::public.report_type",
                    q(cg),
                    q(cs),
                    q(tax),
                ]
            )
            + ")"
        )
    out.append(",\n".join(rows))
    out.append(
        ")\n"
        "insert into public.coa (code, name, level, parent_code, report, normal_balance,\n"
        "                        is_posting, is_contra, classification_id, tax_type, fiscal_treatment)\n"
        "select d.code, d.name, d.level, null,\n"
        "       d.report, d.normal_balance, d.is_posting, d.is_contra,\n"
        "       (select cc.id from public.coa_classification cc\n"
        "         where cc.report = d.class_report and cc.group_code = d.class_group\n"
        "           and cc.subgroup_code is not distinct from d.class_sub),\n"
        "       d.tax_type, 'PERLU_TELAAH'\n"
        "from data d\n"
        "on conflict (code) do update set\n"
        "  name = excluded.name,\n"
        "  level = excluded.level,\n"
        "  report = excluded.report,\n"
        "  normal_balance = excluded.normal_balance,\n"
        "  is_posting = excluded.is_posting,\n"
        "  is_contra = excluded.is_contra,\n"
        "  classification_id = excluded.classification_id,\n"
        "  tax_type = excluded.tax_type;"
    )
    out.append("")

    out.append("with data(code, parent_code) as (\n  values")
    rows = [f"    ({q(code)}, {q(parent)})" for (code, _, _, parent, *_rest) in COA if parent]
    out.append(",\n".join(rows))
    out.append(
        ")\n"
        "update public.coa c\n"
        "set parent_code = d.parent_code\n"
        "from data d\n"
        "where c.code = d.code and c.parent_code is distinct from d.parent_code;"
    )
    out.append("")

    # --- principals ---
    out.append("-- EVT-06: principal + akun piutang")
    out.append("insert into public.principals (code, name, receivable_coa_code) values")
    out.append(
        ",\n".join(f"  ({q(c)}, {q(n)}, {q(a)})" for c, n, a in PRINCIPALS)
    )
    out.append("on conflict (code) do update set name = excluded.name, receivable_coa_code = excluded.receivable_coa_code;")
    out.append("")

    # --- regions ---
    out.append("-- TBD-1: 8 kode daerah yang sudah pasti (EVT-01). 13 sisanya placeholder nonaktif.")
    out.append("insert into public.regions (region_code, name, is_active, is_placeholder) values")
    out.append(",\n".join(f"  ({q(code)}, {q(name)}, true, false)" for code, name in REGIONS))
    out.append("on conflict (region_code) do update set name = excluded.name;")
    out.append("")
    out.append(
        "insert into public.regions (name, is_active, is_placeholder)\n"
        "select 'Daerah ' || lpad(n::text, 2, '0') || ' — kode menyusul (TBD-1)', false, true\n"
        "from generate_series(9, 21) as n\n"
        "where not exists (\n"
        "  select 1 from public.regions r\n"
        "  where r.name = 'Daerah ' || lpad(n::text, 2, '0') || ' — kode menyusul (TBD-1)'\n"
        ");"
    )
    out.append("")

    # --- cash books ---
    out.append("-- KAS-01: satu buku kas per daerah per akun kas/bank (Kas Site = 1-112)")
    out.append(
        "insert into public.cash_books (region_id, coa_code, name, opening_balance, opening_date)\n"
        "select r.id, '1-112', 'Kas Site ' || r.region_code, 0, date '2026-01-01'\n"
        "from public.regions r\n"
        "where r.region_code is not null and r.is_active\n"
        "on conflict (region_id, coa_code) do nothing;"
    )
    out.append("")

    # --- tax parameters ---
    out.append("-- PJK-09: parameter pajak berversi (jangan hardcode)")
    out.append(
        "insert into public.tax_parameters (key, label, value_numeric, value_text, value_json, berlaku_mulai, berlaku_sampai) values\n"
        "  ('PPN_TARIF', 'Tarif PPN', 0.11, null, null, date '2022-04-01', date '2024-12-31'),\n"
        "  ('PPN_TARIF', 'Tarif PPN', 0.12, null, null, date '2025-01-01', null),\n"
        "  ('PPN_DPP_NILAI_LAIN', 'Faktor DPP nilai lain (11/12)', 0.916667, null, null, date '2025-01-01', null),\n"
        "  ('PPH23_TARIF', 'Tarif PPh 23', 0.02, null, null, date '2022-01-01', null),\n"
        "  ('PPH22_TARIF', 'Tarif PPh 22', 0.015, null, null, date '2022-01-01', null),\n"
        "  ('PPH_FINAL_UMKM', 'Tarif final UMKM', 0.005, null, null, date '2022-01-01', null),\n"
        "  ('PPH_JENIS', 'Daftar jenis PPh', null, null,\n"
        "    '[\"TIDAK_ADA\",\"PPH_21\",\"PPH_22\",\"PPH_23\",\"PPH_4_AYAT_2\",\"PPH_25\",\"PPH_29\"]'::jsonb, date '2022-01-01', null),\n"
        "  ('FAKTUR_KODE_TRANSAKSI', 'Kode transaksi faktur pajak', null, null,\n"
        "    '[\"01\",\"02\",\"03\",\"04\",\"07\",\"08\"]'::jsonb, date '2022-04-01', null),\n"
        "  ('EVENT_CODE_PATTERN', 'Pola validasi kode event', null,\n"
        "    '^[A-Z0-9]{2}-[A-Z]{3}-[0-9]{4}$', null, date '2022-01-01', null),\n"
        "  ('EVENT_CODE_TEMPLATE', 'Template kode event', null, '{pt}-{loc}-{seq4}', null, date '2022-01-01', null)\n"
        "on conflict (key, berlaku_mulai) do update set\n"
        "  label = excluded.label, value_numeric = excluded.value_numeric,\n"
        "  value_text = excluded.value_text, value_json = excluded.value_json,\n"
        "  berlaku_sampai = excluded.berlaku_sampai;"
    )
    out.append("")

    target = Path(__file__).resolve().parent.parent / "supabase" / "migrations" / "0004_seed_master.sql"
    target.write_text("\n".join(out), encoding="utf-8")
    print(f"wrote {target} ({len(COA)} COA rows, {len(REGIONS)} regions + 13 placeholders)")


if __name__ == "__main__":
    main()
