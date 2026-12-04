#!/usr/bin/env node
/**
 * Bootstrap akun awal. ROL-01: tidak ada registrasi mandiri — akun hanya dibuat
 * lewat service role (script ini) atau oleh Sysadmin di aplikasi.
 *
 *   node --env-file=.env.local scripts/seed-users.mjs
 *
 * Env:
 *   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *   SEED_SYSADMIN_EMAILS   (comma separated)
 *   SEED_SYSADMIN_PASSWORD (min 12)
 *   SEED_PIC_EMAIL / SEED_PIC_PASSWORD / SEED_PIC_REGION  (opsional, untuk uji isolasi)
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const emails = (process.env.SEED_SYSADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
const password = process.env.SEED_SYSADMIN_PASSWORD ?? "";

if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi.");
  process.exit(1);
}
if (!emails.length) {
  console.error("SEED_SYSADMIN_EMAILS kosong.");
  process.exit(1);
}
if (password.length < 12) {
  console.error("SEED_SYSADMIN_PASSWORD minimal 12 karakter.");
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false } });

async function findUser(email) {
  let page = 1;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((u) => u.email?.toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 200) return null;
    page += 1;
  }
}

async function ensureUser({ email, fullName, role, regionId, mustChange = true }) {
  let user = await findUser(email);

  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role },
      user_metadata: { full_name: fullName },
    });
    if (error) throw error;
    user = data.user;
    console.log(`+ auth user dibuat: ${email}`);
  } else {
    console.log(`= auth user sudah ada: ${email}`);
  }

  const { error: profileError } = await admin.from("users").upsert(
    {
      id: user.id,
      email,
      full_name: fullName,
      role,
      region_id: regionId ?? null,
      is_active: true,
      must_change_password: mustChange,
    },
    { onConflict: "id" },
  );
  if (profileError) throw profileError;
  console.log(`  profil ${role} siap.`);
}

try {
  for (const email of emails) {
    await ensureUser({
      email,
      fullName: email.split("@")[0].replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      role: "SYSADMIN",
    });
  }

  const picEmail = (process.env.SEED_PIC_EMAIL ?? "").trim().toLowerCase();
  const picPassword = process.env.SEED_PIC_PASSWORD ?? "";
  const picRegion = (process.env.SEED_PIC_REGION ?? "").trim().toUpperCase();

  if (picEmail && picPassword && picRegion) {
    const { data: region, error } = await admin
      .from("regions")
      .select("id,region_code")
      .eq("region_code", picRegion)
      .maybeSingle();
    if (error) throw error;
    if (!region) throw new Error(`Region ${picRegion} tidak ditemukan. Jalankan seed master dulu.`);
    await ensureUser({
      email: picEmail,
      fullName: `PIC ${picRegion}`,
      role: "PIC",
      regionId: region.id,
    });
  }

  console.log("\nSelesai. Login, ganti password, dan daftarkan 2FA untuk Sysadmin (ROL-05).");
} catch (error) {
  console.error("Gagal:", error.message ?? error);
  process.exit(1);
}
