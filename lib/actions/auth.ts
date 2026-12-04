"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";

const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
});

export async function signIn(_prev: unknown, formData: FormData): Promise<{ error?: string }> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data login tidak valid" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error || !data.user) {
    await logAudit({
      action: "LOGIN_FAILED",
      actorEmail: parsed.data.email,
      note: error?.message ?? "unknown",
    });
    return { error: "Email atau password salah." };
  }

  const { data: profile } = await supabase
    .from("users")
    .select("id,role,region_id,is_active,must_change_password")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile) {
    await supabase.auth.signOut();
    await logAudit({
      action: "LOGIN_FAILED",
      actorId: data.user.id,
      actorEmail: parsed.data.email,
      note: "profil tidak ditemukan",
    });
    return { error: "Akun belum terdaftar sebagai pengguna. Hubungi Sysadmin." };
  }

  if (!profile.is_active) {
    await supabase.auth.signOut();
    await logAudit({
      action: "LOGIN_FAILED",
      actorId: data.user.id,
      actorEmail: parsed.data.email,
      note: "user nonaktif",
    });
    return { error: "Akun dinonaktifkan. Hubungi Sysadmin." };
  }

  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    await createAdminClient()
      .from("users")
      .update({ last_login_at: new Date().toISOString() })
      .eq("id", data.user.id);
  } catch {
    // Pencatatan waktu login tidak boleh menggagalkan login.
  }

  await logAudit({
    action: "LOGIN",
    actorId: data.user.id,
    actorEmail: parsed.data.email,
    regionId: profile.region_id,
  });

  if (profile.must_change_password) redirect("/change-password");
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    await logAudit({ action: "LOGOUT", actorId: user.id, actorEmail: user.email });
  }
  await supabase.auth.signOut();
  redirect("/login");
}

const passwordSchema = z
  .string()
  .min(12, "Password minimal 12 karakter")
  .regex(/[A-Z]/, "Harus ada huruf besar")
  .regex(/[a-z]/, "Harus ada huruf kecil")
  .regex(/[0-9]/, "Harus ada angka");

export async function changePassword(_prev: unknown, formData: FormData): Promise<{ error?: string; ok?: boolean }> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Password tidak valid" };
  if (password !== confirm) return { error: "Konfirmasi password tidak sama." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };

  await supabase.rpc("complete_password_change");
  await logAudit({
    action: "PASSWORD_CHANGED",
    actorId: user.id,
    actorEmail: user.email,
  });

  redirect("/dashboard");
}
