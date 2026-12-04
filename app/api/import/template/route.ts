import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { IMPORT_COLUMNS, TEMPLATE_VERSION } from "@/lib/import-template";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  await requireAuth();

  const wb = new ExcelJS.Workbook();
  wb.creator = "PK Ledger";

  const ws = wb.addWorksheet("Template");
  const title = ws.addRow([`Template Import Buku Kas ${TEMPLATE_VERSION}`]);
  title.font = { bold: true, size: 13 };
  const hint = ws.addRow([
    "Satu baris = satu mutasi. Isi debit ATAU kredit. Kolom coa = akun lawan. Kode event harus milik daerah Anda.",
  ]);
  hint.font = { italic: true, color: { argb: "FF64748B" } };
  ws.addRow([]);

  const header = ws.addRow(IMPORT_COLUMNS.map((c) => c.header));
  header.font = { bold: true, color: { argb: "FF0F172A" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };

  IMPORT_COLUMNS.forEach((c, i) => {
    ws.getColumn(i + 1).width = Math.max(14, c.header.length + 4);
  });
  ws.views = [{ state: "frozen", ySplit: 4 }];

  const guide = wb.addWorksheet("Petunjuk");
  guide.getColumn(1).width = 22;
  guide.getColumn(2).width = 80;
  guide.addRow(["Kolom", "Keterangan"]).font = { bold: true };
  for (const c of IMPORT_COLUMNS) {
    guide.addRow([c.header, `${c.required ? "WAJIB. " : ""}${c.note ?? ""}`]);
  }
  guide.addRow([]);
  guide.addRow(["Validasi", "Upload → preview per baris → commit. Batch ber-error tidak bisa commit (IMP-04)."]);
  guide.addRow(["Rollback", "Void seluruh transaksi batch selama periode belum terkunci (IMP-05)."]);
  guide.addRow(["Pajak", "PPN wajib nilai; NON_PPN wajib alasan; PPh wajib arah, DPP, tarif, jumlah, bukti, masa."]);
  guide.addRow(["NPWP", "16 digit numerik bila diisi (PJK-08)."]);
  guide.addRow([]);
  guide.addRow(["Contoh baris", "2026-12-01 | BKK-001 | M1-JOG-0001 | Pembayaran dekorasi | debit 1500000 | coa 5-110"]);
  guide.addRow(["Contoh PPN", "2026-12-02 | BKM-001 | (kosong) | Penjualan event | debit 1110000 | coa 4-100 | ppn_flag PPN | ppn_amount 110000"]);

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="PK-Import-BukuKas-${TEMPLATE_VERSION}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
