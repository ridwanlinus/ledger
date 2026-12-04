export type ImportColumn = {
  key: string;
  header: string;
  required?: boolean;
  example: string | number;
  note?: string;
};

/** Template v1 (IMP-06). Kolom COA kas/bank tidak ada: buku kas dipilih saat upload. */
export const IMPORT_COLUMNS: ImportColumn[] = [
  { key: "tanggal", header: "tanggal", required: true, example: "2026-12-01", note: "YYYY-MM-DD atau DD/MM/YYYY" },
  { key: "no_bukti", header: "no_bukti", example: "BKK-001" },
  { key: "kode_event", header: "kode_event", example: "M1-JOG-0001", note: "harus milik daerah Anda (EVT-02)" },
  { key: "uraian", header: "uraian", required: true, example: "Pembayaran dekorasi event" },
  { key: "debit", header: "debit", example: 1500000, note: "isi salah satu debit/kredit" },
  { key: "kredit", header: "kredit", example: "" },
  { key: "coa", header: "coa", required: true, example: "5-110", note: "akun posting aktif (KAS-04)" },
  { key: "ppn_flag", header: "ppn_flag", example: "", note: "PPN / NON_PPN (wajib untuk akun 4-xxx)" },
  { key: "ppn_reason", header: "ppn_reason", example: "" },
  { key: "ppn_amount", header: "ppn_amount", example: "" },
  { key: "pph_jenis", header: "pph_jenis", example: "TIDAK_ADA" },
  { key: "pph_arah", header: "pph_arah", example: "" },
  { key: "pph_dpp", header: "pph_dpp", example: "" },
  { key: "pph_tarif", header: "pph_tarif", example: "" },
  { key: "pph_amount", header: "pph_amount", example: "" },
  { key: "pph_bukti_no", header: "pph_bukti_no", example: "" },
  { key: "pph_masa", header: "pph_masa", example: "" },
  { key: "npwp_lawan", header: "npwp_lawan", example: "", note: "16 digit bila diisi (PJK-08)" },
  { key: "nama_lawan", header: "nama_lawan", example: "" },
];

export const TEMPLATE_VERSION = "v1";

export function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export const HEADER_MAP: Record<string, string> = Object.fromEntries(
  IMPORT_COLUMNS.flatMap((c) => [
    [normalizeHeader(c.header), c.key],
    [normalizeHeader(c.key), c.key],
  ]),
);
