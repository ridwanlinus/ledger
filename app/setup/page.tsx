import type { Metadata } from "next";
import Link from "next/link";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isConfigured } from "@/lib/supabase/config";
import { Badge, Notice } from "@/components/ui";

export const metadata: Metadata = { title: "Setup Supabase — PK Ledger" };
export const dynamic = "force-dynamic";

const ENV_ROWS = [
  {
    key: "NEXT_PUBLIC_SUPABASE_URL",
    value: SUPABASE_URL,
    hint: "Project Settings → API → Project URL (https://<ref>.supabase.co)",
  },
  {
    key: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    value: SUPABASE_ANON_KEY,
    hint: "Project Settings → API → anon/public key",
  },
  {
    key: "SUPABASE_SERVICE_ROLE_KEY",
    value: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    hint: "Hanya server: dipakai seeding akun dan audit. Jangan pernah dipakai di browser.",
  },
];

const STEPS = [
  {
    title: "Buat project Supabase",
    body: "Buat project di supabase.com, lalu buka SQL Editor.",
  },
  {
    title: "Jalankan migrasi berurutan",
    body: "0001_schema.sql → 0002_rls.sql → 0003_functions.sql → 0004_seed_master.sql (folder supabase/migrations).",
  },
  {
    title: "Isi .env.local",
    body: "Salin .env.example menjadi .env.local, lalu isi URL, anon key, dan service role key. Service role key hanya untuk server.",
  },
  {
    title: "Buat akun Sysadmin",
    body: "Isi SEED_SYSADMIN_EMAILS dan SEED_SYSADMIN_PASSWORD di .env.local, lalu jalankan npm run seed:users.",
  },
  {
    title: "Jalankan ulang server",
    body: "Hentikan lalu start ulang dev server supaya nilai env terbaca, kemudian masuk lewat /login.",
  },
];

export default function SetupPage() {
  const configured = isConfigured();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-2xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-lg font-bold text-white">
            PK
          </div>
          <h1 className="text-lg font-semibold text-slate-900">Setup Supabase</h1>
          <p className="text-sm text-slate-500">PK Ledger butuh koneksi ke project Supabase sebelum bisa dipakai.</p>
        </div>

        <div className="card space-y-4 p-5">
          <Notice tone={configured ? "teal" : "red"} title={configured ? "Konfigurasi terdeteksi" : "Supabase belum dikonfigurasi"}>
            {configured
              ? "URL dan anon key sudah terbaca. Pastikan migrasi sudah dijalankan dan akun Sysadmin sudah di-seed."
              : "Isi variabel berikut di .env.local, lalu jalankan ulang server. Aplikasi tidak bisa login sebelum ini selesai."}
          </Notice>

          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {ENV_ROWS.map((row) => (
              <div key={row.key} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <code className="text-xs font-semibold text-slate-800">{row.key}</code>
                  <div className="text-[11px] text-slate-500">{row.hint}</div>
                </div>
                <Badge tone={row.value ? "green" : "red"}>{row.value ? "terisi" : "kosong"}</Badge>
              </div>
            ))}
          </div>

          <ol className="space-y-2 text-sm text-slate-600">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600">
                  {index + 1}
                </span>
                <span>
                  <span className="font-medium text-slate-800">{step.title}.</span> {step.body}
                </span>
              </li>
            ))}
          </ol>

          <div className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-600">
            cp .env.example .env.local
            <br />
            npm run seed:users
            <br />
            npm run dev
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
            <span className="text-slate-500">Detail lengkap ada di README bagian “Setup”.</span>
            <Link href="/login" className="btn-primary px-3 py-1.5 text-xs">
              Ke halaman login
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
