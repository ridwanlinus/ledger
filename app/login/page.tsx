import type { Metadata } from "next";
import Link from "next/link";
import { isConfigured } from "@/lib/supabase/config";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk — PK Ledger" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const configured = isConfigured();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-lg font-bold text-white">
            PK
          </div>
          <h1 className="text-lg font-semibold text-slate-900">PK Ledger</h1>
          <p className="text-sm text-slate-500">General Ledger Multi-Daerah</p>
        </div>

        <div className="card p-5">
          {!configured ? (
            <div className="space-y-2 text-sm text-slate-600">
              <p className="font-semibold text-rose-700">Supabase belum dikonfigurasi</p>
              <p>
                Salin <code className="rounded bg-slate-100 px-1">.env.example</code> menjadi{" "}
                <code className="rounded bg-slate-100 px-1">.env.local</code>, isi URL, anon key, dan service role
                key, lalu jalankan ulang server.
              </p>
              <p>Lihat README bagian “Setup Supabase”, atau buka <Link href="/setup" className="font-medium text-teal-700 underline">halaman setup</Link>.</p>
            </div>
          ) : (
            <LoginForm initialError={params.error} />
          )}
        </div>

        <p className="mt-4 text-center text-xs leading-relaxed text-slate-400">
          Akun hanya dibuat oleh Sysadmin. Tidak ada registrasi mandiri (ROL-01).
        </p>
      </div>
    </main>
  );
}
