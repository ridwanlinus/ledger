"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth, assertRegionAccess } from "@/lib/auth";
import { dbMessage, fail, succeed } from "./util";
import { num, str } from "@/lib/format";

const docSchema = z.object({
  doc_type: z.enum(["FAKTUR_KELUARAN", "FAKTUR_MASUKAN", "BUKTI_POTONG_DITERIMA", "BUKTI_POTONG_DITERBITKAN"]),
  doc_number: z.string().min(3, "Nomor dokumen wajib diisi"),
  doc_date: z.string().min(10, "Tanggal dokumen wajib diisi"),
  counterpart_name: z.string().min(2, "Nama lawan transaksi wajib diisi"),
  counterpart_tax_id: z.string().optional(),
  transaction_code: z.string().optional(),
  dpp: z.number().min(0),
  ppn_amount: z.number().min(0),
  pph_jenis: z.string().optional(),
  pph_amount: z.number().min(0),
  masa_month: z.number().min(1).max(12),
  notes: z.string().optional(),
});

export async function createTaxDocument(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const docDate = str(formData.get("doc_date"));
  const regionId = profile.role === "PIC" ? profile.region_id : str(formData.get("region_id"));
  if (!regionId) fail("/tax/documents", "Daerah wajib dipilih.");
  assertRegionAccess(profile, regionId);

  const parsed = docSchema.safeParse({
    doc_type: str(formData.get("doc_type")),
    doc_number: str(formData.get("doc_number")),
    doc_date: docDate,
    counterpart_name: str(formData.get("counterpart_name")),
    counterpart_tax_id: str(formData.get("counterpart_tax_id")).replace(/\D/g, ""),
    transaction_code: str(formData.get("transaction_code")),
    dpp: num(formData.get("dpp")),
    ppn_amount: num(formData.get("ppn_amount")),
    pph_jenis: str(formData.get("pph_jenis")),
    pph_amount: num(formData.get("pph_amount")),
    masa_month: Number(docDate.slice(5, 7)) || 1,
    notes: str(formData.get("notes")),
  });

  if (!parsed.success) fail("/tax/documents", parsed.error.issues[0]?.message ?? "Data dokumen tidak valid.");
  const d = parsed.data;

  if (d.counterpart_tax_id && !/^\d{16}$/.test(d.counterpart_tax_id)) {
    fail("/tax/documents", "NPWP/NIK lawan transaksi harus 16 digit numerik (PJK-08).");
  }

  const isFaktur = d.doc_type === "FAKTUR_KELUARAN" || d.doc_type === "FAKTUR_MASUKAN";
  if (isFaktur && d.dpp <= 0) fail("/tax/documents", "DPP wajib diisi untuk faktur pajak (PJK-04).");
  if (isFaktur && !d.transaction_code) fail("/tax/documents", "Kode transaksi faktur wajib dipilih (PJK-04).");

  const { error } = await supabase.from("tax_documents").insert({
    region_id: regionId,
    doc_type: d.doc_type,
    doc_number: d.doc_number,
    doc_date: d.doc_date,
    counterpart_name: d.counterpart_name,
    counterpart_tax_id: d.counterpart_tax_id || null,
    transaction_code: d.transaction_code || null,
    dpp: d.dpp,
    ppn_amount: d.ppn_amount,
    pph_jenis: d.pph_jenis && d.pph_jenis !== "TIDAK_ADA" ? d.pph_jenis : null,
    pph_amount: d.pph_amount || null,
    masa_year: Number(docDate.slice(0, 4)),
    masa_month: d.masa_month,
    notes: d.notes || null,
    created_by: profile.id,
    updated_by: profile.id,
  });

  if (error) fail("/tax/documents", dbMessage(error.message));
  revalidatePath("/tax/documents");
  revalidatePath("/tax");
  succeed("/tax/documents", `Dokumen ${d.doc_number} disimpan.`);
}
