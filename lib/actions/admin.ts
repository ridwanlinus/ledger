"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { dbMessage, fail, succeed } from "./util";
import { str } from "@/lib/format";

async function requireSysadmin() {
  const ctx = await requireAuth();
  if (ctx.profile.role !== "SYSADMIN") fail("/admin/users", "Hanya Sysadmin (ROL-01).");
  return ctx;
}

const createUserSchema = z.object({
  email: z.string().trim().email("Email tidak valid"),
  full_name: z.string().trim().min(3, "Nama wajib diisi"),
  role: z.enum(["SYSADMIN", "PIC"]),
  region_id: z.string().uuid().optional().or(z.literal("")),
  password: z.string().min(12, "Password awal minimal 12 karakter"),
});

export async function createUser(formData: FormData) {
  const { profile } = await requireSysadmin();
  const parsed = createUserSchema.safeParse({
    email: str(formData.get("email")).toLowerCase(),
    full_name: str(formData.get("full_name")),
    role: str(formData.get("role")),
    region_id: str(formData.get("region_id")),
    password: str(formData.get("password")),
  });

  if (!parsed.success) fail("/admin/users", parsed.error.issues[0]?.message ?? "Data tidak valid.");
  const input = parsed.data;

  if (input.role === "PIC" && !input.region_id) fail("/admin/users", "PIC wajib terikat ke satu daerah (ROL-02).");
  if (input.role === "SYSADMIN" && input.region_id) fail("/admin/users", "Sysadmin tidak terikat daerah.");

  const admin = createAdminClient();

  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    app_metadata: { role: input.role },
    user_metadata: { full_name: input.full_name },
  });

  if (authError || !created.user) fail("/admin/users", dbMessage(authError?.message ?? "Gagal membuat akun auth."));

  const { error: profileError } = await admin.from("users").insert({
    id: created.user.id,
    email: input.email,
    full_name: input.full_name,
    role: input.role,
    region_id: input.role === "PIC" ? input.region_id : null,
    is_active: true,
    must_change_password: true,
    created_by: profile.id,
    updated_by: profile.id,
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    fail("/admin/users", dbMessage(profileError.message));
  }

  await logAudit({
    action: "USER_CREATED",
    tableName: "users",
    recordId: created.user.id,
    regionId: input.region_id || null,
    actorId: profile.id,
    actorEmail: profile.email,
    after: { email: input.email, role: input.role, region_id: input.region_id || null },
  });

  revalidatePath("/admin/users");
  succeed("/admin/users", `Akun ${input.email} dibuat. Pengguna wajib ganti password saat login pertama.`);
}

export async function setUserActive(formData: FormData) {
  const { profile } = await requireSysadmin();
  const id = str(formData.get("user_id"));
  const active = str(formData.get("active")) === "1";
  const admin = createAdminClient();

  if (id === profile.id) fail("/admin/users", "Tidak bisa menonaktifkan akun sendiri.");

  const { data: target } = await admin.from("users").select("id,email,region_id,role").eq("id", id).maybeSingle();
  if (!target) fail("/admin/users", "Pengguna tidak ditemukan.");
  if (target.role === "SYSADMIN" && !active) {
    const { count } = await admin
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("role", "SYSADMIN")
      .eq("is_active", true);
    if ((count ?? 0) <= 1) fail("/admin/users", "Tidak bisa menonaktifkan Sysadmin terakhir.");
  }

  const { error } = await admin.from("users").update({ is_active: active, updated_by: profile.id }).eq("id", id);
  if (error) fail("/admin/users", dbMessage(error.message));

  await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });

  await logAudit({
    action: active ? "USER_ACTIVATED" : "USER_DEACTIVATED",
    tableName: "users",
    recordId: id,
    regionId: target.region_id,
    actorId: profile.id,
    actorEmail: profile.email,
    note: target.email,
  });

  revalidatePath("/admin/users");
  succeed("/admin/users", `Akun ${target.email} ${active ? "diaktifkan" : "dinonaktifkan"} (INT-01).`);
}

export async function resetUserPassword(formData: FormData) {
  const { profile } = await requireSysadmin();
  const id = str(formData.get("user_id"));
  const password = str(formData.get("password"));
  if (password.length < 12) fail("/admin/users", "Password minimal 12 karakter.");

  const admin = createAdminClient();
  const { data: target } = await admin.from("users").select("id,email,region_id").eq("id", id).maybeSingle();
  if (!target) fail("/admin/users", "Pengguna tidak ditemukan.");

  const { error } = await admin.auth.admin.updateUserById(id, { password });
  if (error) fail("/admin/users", dbMessage(error.message));

  await admin.from("users").update({ must_change_password: true, updated_by: profile.id }).eq("id", id);

  await logAudit({
    action: "PASSWORD_RESET",
    tableName: "users",
    recordId: id,
    regionId: target.region_id,
    actorId: profile.id,
    actorEmail: profile.email,
    note: target.email,
  });

  revalidatePath("/admin/users");
  succeed("/admin/users", `Password ${target.email} direset. Pengguna wajib mengganti saat login.`);
}

export async function setPeriodStatus(formData: FormData) {
  const { profile } = await requireSysadmin();
  const year = Number(str(formData.get("year")));
  const month = Number(str(formData.get("month")));
  const region = str(formData.get("region_id")) || null;
  const status = str(formData.get("status")) === "LOCKED" ? "LOCKED" : "OPEN";
  const note = str(formData.get("note")) || null;

  if (!year || !month) fail("/admin/periods", "Periode tidak valid.");

  const { error } = await (await import("@/lib/supabase/server")).createClient().then((s) =>
    s.rpc("set_period_status", {
      p_year: year,
      p_month: month,
      p_region: region,
      p_status: status,
      p_note: note,
    }),
  );

  if (error) fail("/admin/periods", dbMessage(error.message));

  const h = await headers();
  await logAudit({
    action: status === "LOCKED" ? "PERIOD_LOCKED" : "PERIOD_UNLOCKED",
    tableName: "periods",
    recordId: `${year}-${month}-${region ?? "GLOBAL"}`,
    regionId: region,
    actorId: profile.id,
    actorEmail: profile.email,
    ip: h.get("x-forwarded-for")?.split(",")[0] ?? null,
    note: note ?? undefined,
  });

  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  succeed("/admin/periods", `Periode ${month}/${year} ${status === "LOCKED" ? "dikunci" : "dibuka"}.`);
}
