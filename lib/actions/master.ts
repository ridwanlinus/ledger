"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth";
import { dbMessage, fail, succeed } from "./util";
import { parseMoney, str } from "@/lib/format";

async function requireSysadminAction(path: string) {
  const ctx = await requireAuth();
  if (ctx.profile.role !== "SYSADMIN") fail(path, "Hanya Sysadmin yang dapat mengubah master (COA-01).");
  return ctx;
}

export async function createCoaAccount(formData: FormData) {
  const { supabase, profile } = await requireSysadminAction("/master/coa");
  const code = str(formData.get("code"));
  const name = str(formData.get("name"));
  const parent = str(formData.get("parent_code")) || null;
  const level = str(formData.get("level")) || "POSTING";
  const report = str(formData.get("report")) || "RL";
  const normal = str(formData.get("normal_balance")) || "D";
  const taxType = str(formData.get("tax_type")) || null;

  if (!/^[1-9]-[0-9]{3}$/.test(code)) fail("/master/coa", "Format kode harus D-DDD (COA-02).");
  if (!name) fail("/master/coa", "Nama akun wajib diisi.");
  if (level !== "POSTING" && level !== "H1" && level !== "H2" && level !== "H3") {
    fail("/master/coa", "Level tidak valid.");
  }

  const isPosting = level === "POSTING";

  const { error } = await supabase.from("coa").insert({
    code,
    name,
    level,
    parent_code: parent,
    report,
    normal_balance: normal,
    is_posting: isPosting,
    is_active: true,
    tax_type: taxType,
    fiscal_treatment: "PERLU_TELAAH",
    created_by: profile.id,
    updated_by: profile.id,
  });

  if (error) fail("/master/coa", dbMessage(error.message));
  revalidatePath("/master/coa");
  succeed("/master/coa", `Akun ${code} ditambahkan.`);
}

export async function toggleCoaActive(formData: FormData) {
  const { supabase, profile } = await requireSysadminAction("/master/coa");
  const code = str(formData.get("code"));
  const active = str(formData.get("active")) === "1";

  const { error } = await supabase
    .from("coa")
    .update({ is_active: active, updated_by: profile.id })
    .eq("code", code);

  if (error) fail("/master/coa", dbMessage(error.message));
  revalidatePath("/master/coa");
  succeed("/master/coa", `Akun ${code} ${active ? "diaktifkan" : "dinonaktifkan"}.`);
}

export async function updateCoaAttributes(formData: FormData) {
  const { supabase, profile } = await requireSysadminAction("/master/coa");
  const code = str(formData.get("code"));
  const fiscal = str(formData.get("fiscal_treatment"));
  const classificationId = str(formData.get("classification_id")) || null;
  const name = str(formData.get("name"));

  const { error } = await supabase
    .from("coa")
    .update({
      name: name || undefined,
      fiscal_treatment: fiscal,
      classification_id: classificationId,
      updated_by: profile.id,
    })
    .eq("code", code);

  if (error) fail("/master/coa", dbMessage(error.message));
  revalidatePath("/master/coa");
  succeed("/master/coa", `Atribut akun ${code} diperbarui.`);
}

export async function createPrincipal(formData: FormData) {
  const { supabase } = await requireSysadminAction("/master/settings");
  const code = str(formData.get("code")).toUpperCase();
  const name = str(formData.get("name"));
  const coa = str(formData.get("receivable_coa_code"));

  if (!/^[A-Z0-9]{2}$/.test(code)) fail("/master/settings", "Kode PT harus 2 karakter (EVT-01).");
  if (!name || !coa) fail("/master/settings", "Nama dan akun piutang wajib diisi (EVT-06).");

  const { error } = await supabase.from("principals").insert({ code, name, receivable_coa_code: coa });
  if (error) fail("/master/settings", dbMessage(error.message));
  revalidatePath("/master/settings");
  succeed("/master/settings", `Principal ${code} ditambahkan.`);
}

export async function createTaxParameter(formData: FormData) {
  const { supabase } = await requireSysadminAction("/master/settings");
  const key = str(formData.get("key")).toUpperCase();
  const label = str(formData.get("label"));
  const numeric = parseMoney(formData.get("value_numeric"));
  const text = str(formData.get("value_text")) || null;
  const start = str(formData.get("berlaku_mulai"));
  const end = str(formData.get("berlaku_sampai")) || null;

  if (!key || !start) fail("/master/settings", "Key dan tanggal berlaku wajib diisi (PJK-09).");

  const { error } = await supabase.from("tax_parameters").insert({
    key,
    label: label || null,
    value_numeric: numeric,
    value_text: text,
    berlaku_mulai: start,
    berlaku_sampai: end,
  });

  if (error) fail("/master/settings", dbMessage(error.message));
  revalidatePath("/master/settings");
  succeed("/master/settings", `Parameter ${key} ditambahkan.`);
}
