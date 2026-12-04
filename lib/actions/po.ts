"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, assertRegionAccess } from "@/lib/auth";
import { dbMessage, fail, succeed } from "./util";
import { parseMoney, str } from "@/lib/format";

export async function createPo(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const regionId = profile.role === "PIC" ? profile.region_id : str(formData.get("region_id"));
  if (!regionId) fail("/po", "Daerah wajib dipilih.");

  const noPo = str(formData.get("no_po"));
  const tglPo = str(formData.get("tgl_po"));
  if (!noPo || !tglPo) fail("/po", "Nomor PO dan tanggal PO wajib diisi (POP-01).");

  const { error } = await supabase.from("po_progress").insert({
    region_id: regionId,
    no_po: noPo,
    tgl_po: tglPo,
    event_code: str(formData.get("event_code")) || null,
    status_pelaksanaan: "PO",
    status_pembayaran: "BELUM",
    nilai_po: parseMoney(formData.get("nilai_po")),
    catatan: str(formData.get("catatan")) || null,
    created_by: profile.id,
    updated_by: profile.id,
  });

  if (error) fail("/po", dbMessage(error.message));
  revalidatePath("/po");
  succeed("/po", `PO ${noPo} dicatat.`);
}

export async function advancePo(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const id = str(formData.get("po_id"));
  const back = "/po";

  const { data: po } = await supabase
    .from("po_progress")
    .select("id,region_id,no_po,status_pelaksanaan,status_pembayaran,nilai_po")
    .eq("id", id)
    .maybeSingle();
  if (!po) fail(back, "PO tidak ditemukan.");
  assertRegionAccess(profile, po.region_id);

  const flow = ["PO", "PELAKSANAAN", "SELESAI", "DIINVOICEKAN", "LUNAS"] as const;
  const idx = flow.indexOf(po.status_pelaksanaan as (typeof flow)[number]);
  const next = flow[idx + 1];
  if (!next) fail(back, "PO sudah LUNAS.");

  const patch: Record<string, unknown> = { status_pelaksanaan: next, updated_by: profile.id };
  if (next === "SELESAI") patch.tgl_selesai = str(formData.get("tgl_selesai")) || new Date().toISOString().slice(0, 10);
  if (next === "DIINVOICEKAN") {
    patch.no_invoice = str(formData.get("no_invoice")) || null;
    patch.tgl_invoice = str(formData.get("tgl_invoice")) || new Date().toISOString().slice(0, 10);
  }
  if (next === "LUNAS") {
    patch.tgl_lunas = str(formData.get("tgl_lunas")) || new Date().toISOString().slice(0, 10);
    patch.status_pembayaran = "LUNAS";
  }

  if (next === "DIINVOICEKAN" && !patch.no_invoice) fail(back, "Nomor invoice wajib diisi saat status Diinvoicekan.");

  const { error } = await supabase.from("po_progress").update(patch).eq("id", id);
  if (error) fail(back, dbMessage(error.message));

  revalidatePath(back);
  succeed(back, `PO ${po.no_po} → ${next}.`);
}

export async function updatePoPayment(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const id = str(formData.get("po_id"));
  const status = str(formData.get("status_pembayaran"));

  const { data: po } = await supabase.from("po_progress").select("region_id,no_po").eq("id", id).maybeSingle();
  if (!po) fail("/po", "PO tidak ditemukan.");
  assertRegionAccess(profile, po.region_id);

  if (!["BELUM", "SEBAGIAN", "LUNAS"].includes(status)) fail("/po", "Status pembayaran tidak valid.");

  const { error } = await supabase
    .from("po_progress")
    .update({
      status_pembayaran: status,
      tgl_lunas: status === "LUNAS" ? new Date().toISOString().slice(0, 10) : null,
      updated_by: profile.id,
    })
    .eq("id", id);

  if (error) fail("/po", dbMessage(error.message));
  revalidatePath("/po");
  succeed("/po", `Pembayaran PO ${po.no_po} diperbarui.`);
}
