"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth, assertRegionAccess } from "@/lib/auth";
import { dbMessage, fail, succeed } from "./util";
import { str } from "@/lib/format";

const createSchema = z.object({
  principal_code: z.string().regex(/^[A-Z0-9]{2}$/, "Kode PT harus 2 karakter"),
  sales_type: z.enum(["MF", "PB", "MG"]).optional().or(z.literal("")),
  program: z.string().max(80).optional(),
  description: z.string().max(200).optional(),
});

export async function createEventCode(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const parsed = createSchema.safeParse({
    principal_code: str(formData.get("principal_code")).toUpperCase(),
    sales_type: str(formData.get("sales_type")),
    program: str(formData.get("program")),
    description: str(formData.get("description")),
  });
  if (!parsed.success) fail("/master/event-codes", parsed.error.issues[0]?.message ?? "Data tidak valid.");

  const regionId = profile.role === "PIC" ? profile.region_id : str(formData.get("region_id")) || profile.region_id;

  const { data, error } = await supabase.rpc("create_event_code", {
    p_principal_code: parsed.data.principal_code,
    p_sales_type: parsed.data.sales_type || null,
    p_program: parsed.data.program || null,
    p_description: parsed.data.description || null,
    p_region_id: regionId,
  });

  if (error) fail("/master/event-codes", dbMessage(error.message));

  const created = Array.isArray(data) ? data[0] : data;
  revalidatePath("/master/event-codes");
  succeed("/master/event-codes", `Kode event dibuat: ${created?.code ?? ""}`);
}

export async function voidEventCode(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const id = str(formData.get("id"));
  const reason = str(formData.get("reason"));

  const { data: row } = await supabase
    .from("event_codes")
    .select("id,region_id,code,status")
    .eq("id", id)
    .maybeSingle();

  if (!row) fail("/master/event-codes", "Kode event tidak ditemukan.");
  assertRegionAccess(profile, row.region_id);
  if (reason.length < 5) fail("/master/event-codes", "Alasan void wajib diisi (EVT-04).");
  if (row.status === "VOID") fail("/master/event-codes", "Kode event sudah void.");

  const { error } = await supabase.rpc("void_event_code", { p_id: id, p_reason: reason });

  if (error) fail("/master/event-codes", dbMessage(error.message));
  revalidatePath("/master/event-codes");
  succeed("/master/event-codes", `Kode ${row.code} di-void.`);
}
