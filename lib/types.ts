export type Role = "SYSADMIN" | "PIC";
export type ReportType = "NR" | "RL";
export type NormalBalance = "D" | "K";
export type RecordStatus = "DRAFT" | "POSTED" | "VOID";
export type PpnFlag = "PPN" | "NON_PPN";
export type JournalSource = "CASH_BOOK" | "IMPORT" | "MANUAL" | "REVERSAL";
export type FiscalTreatment =
  | "DEDUCTIBLE"
  | "NON_DEDUCTIBLE"
  | "FINAL"
  | "NON_OBJEK"
  | "PERLU_TELAAH";

export const TAX_TYPES = [
  "PPN_KELUARAN",
  "PPN_MASUKAN",
  "PPH21",
  "PPH22_DIMUKA",
  "PPH23_DIMUKA",
  "PPH23_HUTANG",
  "PPH25_DIMUKA",
  "PPH_FINAL_HUTANG",
  "PPH_FINAL_BEBAN",
  "PPH_BADAN_HUTANG",
  "PPH_BADAN_BEBAN",
  "PBB",
  "DENDA_PAJAK",
] as const;
export type TaxType = (typeof TAX_TYPES)[number];

export const PPH_JENIS = [
  "TIDAK_ADA",
  "PPH_21",
  "PPH_22",
  "PPH_23",
  "PPH_4_AYAT_2",
  "PPH_25",
  "PPH_29",
] as const;
export type PphJenis = (typeof PPH_JENIS)[number];

export type Region = {
  id: string;
  region_code: string | null;
  name: string;
  tax_id: string | null;
  nitku: string | null;
  address: string | null;
  is_active: boolean;
  is_placeholder: boolean;
  opening_balance_date: string | null;
};

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  region_id: string | null;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  regions?: { region_code: string | null; name: string } | null;
};

export type CoaRow = {
  id: string;
  code: string;
  name: string;
  level: "H1" | "H2" | "H3" | "POSTING";
  parent_code: string | null;
  report: ReportType;
  normal_balance: NormalBalance;
  is_posting: boolean;
  is_contra: boolean;
  is_active: boolean;
  classification_id: string | null;
  tax_type: TaxType | null;
  fiscal_treatment: FiscalTreatment;
  coa_classification?: { report: ReportType; group_code: string; subgroup_code: string | null } | null;
};

export type Principal = {
  id: string;
  code: string;
  name: string;
  receivable_coa_code: string;
  is_active: boolean;
};

export type EventCode = {
  id: string;
  region_id: string;
  principal_code: string;
  code: string;
  seq: number;
  sales_type: string | null;
  program: string | null;
  description: string | null;
  status: RecordStatus;
  void_reason: string | null;
  created_at: string;
  regions?: { region_code: string | null } | null;
};

export type CashBook = {
  id: string;
  region_id: string;
  coa_code: string;
  name: string;
  opening_balance: number;
  opening_date: string;
  is_active: boolean;
};

export type CashEntry = {
  id: string;
  region_id: string;
  cash_book_id: string;
  entry_date: string;
  no_bukti: string | null;
  event_code: string | null;
  description: string;
  debit: number;
  credit: number;
  coa_code: string;
  ppn_flag: PpnFlag | null;
  ppn_reason: string | null;
  ppn_dpp: number | null;
  ppn_amount: number | null;
  pph_jenis: string;
  pph_arah: "DIPOTONG_PIHAK_LAIN" | "KAMI_POTONG" | null;
  pph_dpp: number | null;
  pph_tarif: number | null;
  pph_amount: number | null;
  pph_bukti_no: string | null;
  pph_masa: string | null;
  status: RecordStatus;
  journal_id: string | null;
  void_reason: string | null;
  created_at: string;
  coa?: { name: string } | null;
};

export type Journal = {
  id: string;
  region_id: string;
  journal_no: string;
  journal_date: string;
  source: JournalSource;
  event_code: string | null;
  description: string | null;
  status: RecordStatus;
  reversal_of: string | null;
  created_at: string;
  created_by: string | null;
};

export type JournalLine = {
  id: string;
  journal_id: string;
  region_id: string;
  coa_code: string;
  debit: number;
  credit: number;
  description: string | null;
  cash_entry_id: string | null;
};

export type TrialBalanceRow = {
  coa_code: string;
  coa_name: string;
  report: ReportType;
  level: string;
  parent_code: string | null;
  is_posting: boolean;
  normal_balance: NormalBalance;
  classification: string | null;
  fiscal_treatment: FiscalTreatment;
  opening: number;
  mut_debit: number;
  mut_credit: number;
  ending: number;
};

export type LedgerRow = {
  journal_id: string;
  journal_no: string;
  journal_date: string;
  description: string | null;
  coa_code: string;
  debit: number;
  credit: number;
  event_code: string | null;
  source: JournalSource;
  balance: number;
};

export type CashLedgerRow = {
  entry_id: string;
  entry_date: string;
  no_bukti: string | null;
  event_code: string | null;
  description: string;
  coa_code: string;
  coa_name: string | null;
  debit: number;
  credit: number;
  status: RecordStatus;
  journal_no: string | null;
  balance: number;
};

export type PoRow = {
  id: string;
  region_id: string;
  no_po: string;
  tgl_po: string;
  event_code: string | null;
  status_pelaksanaan: "PO" | "PELAKSANAAN" | "SELESAI" | "DIINVOICEKAN" | "LUNAS";
  tgl_selesai: string | null;
  no_invoice: string | null;
  tgl_invoice: string | null;
  status_pembayaran: "BELUM" | "SEBAGIAN" | "LUNAS";
  nilai_po: number | null;
  tgl_lunas: string | null;
  catatan: string | null;
};

export type TaxDocument = {
  id: string;
  region_id: string;
  doc_type: "FAKTUR_KELUARAN" | "FAKTUR_MASUKAN" | "BUKTI_POTONG_DITERIMA" | "BUKTI_POTONG_DITERBITKAN";
  doc_number: string;
  doc_date: string;
  counterpart_name: string;
  counterpart_tax_id: string | null;
  transaction_code: string | null;
  dpp: number;
  ppn_amount: number | null;
  pph_jenis: string | null;
  pph_amount: number | null;
  masa_year: number;
  masa_month: number;
  notes: string | null;
};

export type TaxParameter = {
  id: string;
  key: string;
  label: string | null;
  value_numeric: number | null;
  value_text: string | null;
  berlaku_mulai: string;
  berlaku_sampai: string | null;
};

export type ImportBatch = {
  id: string;
  region_id: string;
  file_name: string;
  template_version: string;
  status: "UPLOADED" | "VALIDATED" | "COMMITTED" | "ROLLED_BACK";
  row_count: number;
  valid_count: number;
  error_count: number;
  created_at: string;
  committed_at: string | null;
  rolled_back_at: string | null;
  note: string | null;
};

export type ImportRow = {
  id: string;
  import_id: string;
  row_no: number;
  payload: Record<string, string>;
  errors: { field: string; message: string }[];
  is_valid: boolean;
  cash_entry_id: string | null;
  duplicate_of: string | null;
};

export type AuditLog = {
  id: number;
  occurred_at: string;
  actor_email: string | null;
  action: string;
  table_name: string | null;
  record_id: string | null;
  region_id: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  note: string | null;
};

export type Period = {
  id: string;
  region_id: string | null;
  period_year: number;
  period_month: number;
  status: "OPEN" | "LOCKED";
  locked_at: string | null;
  note: string | null;
  regions?: { region_code: string | null; name: string } | null;
};
