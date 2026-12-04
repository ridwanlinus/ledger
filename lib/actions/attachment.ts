"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, assertRegionAccess } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { dbMessage, fail, succeed } from "./util";
import { str } from "@/lib/format";

const MAX_BYTES = 10 * 1024 * 1024;
const MIME_ALLOWED = ["application/pdf", "image/png", "image/jpeg", "image/webp", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv"];

export async function uploadAttachment(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const journalId = str(formData.get("journal_id"));
  const back = str(formData.get("redirect_to")) || `/journals/${journalId}`;

  const { data: journal } = await supabase
    .from("journals")
    .select("id,region_id")
    .eq("id", journalId)
    .maybeSingle();
  if (!journal) fail(back, "Jurnal tidak ditemukan.");
  assertRegionAccess(profile, journal.region_id);

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) fail(back, "Pilih file bukti terlebih dahulu.");
  if (file.size > MAX_BYTES) fail(back, "Ukuran file maksimal 10 MB.");
  if (file.type && !MIME_ALLOWED.includes(file.type)) fail(back, "Tipe file tidak didukung.");

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const path = `${journal.region_id}/${journalId}/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from("attachments")
    .upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });

  if (uploadError) fail(back, dbMessage(uploadError.message));

  const { error } = await supabase.from("attachments").insert({
    region_id: journal.region_id,
    journal_id: journalId,
    file_path: path,
    file_name: file.name,
    mime_type: file.type || null,
    size_bytes: file.size,
    uploaded_by: profile.id,
  });

  if (error) fail(back, dbMessage(error.message));
  revalidatePath(back);
  succeed(back, "Bukti terunggah (akses lewat URL bertanda tangan).");
}

/** Short-lived signed URL (INT-05); the region/path is checked before signing. */
export async function attachmentUrl(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const id = str(formData.get("attachment_id"));
  const back = str(formData.get("redirect_to")) || "/journals";

  const { data: att } = await supabase
    .from("attachments")
    .select("id,region_id,file_path")
    .eq("id", id)
    .maybeSingle();
  if (!att) fail(back, "Lampiran tidak ditemukan.");
  assertRegionAccess(profile, att.region_id);

  const admin = createAdminClient();
  const { data, error } = await admin.storage.from("attachments").createSignedUrl(att.file_path, 60);
  if (error || !data?.signedUrl) fail(back, "Gagal membuat tautan lampiran.");

  const { redirect } = await import("next/navigation");
  redirect(data.signedUrl);
}
