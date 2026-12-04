import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { MfaPanel } from "./panel";

export const dynamic = "force-dynamic";

export default async function MfaPage() {
  const { profile, supabase } = await requireAuth();
  if (profile.role !== "SYSADMIN") redirect("/dashboard");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const verified = (factors?.totp ?? []).filter((f) => f.status === "verified");

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md">
        <div className="card p-6">
          <h1 className="text-lg font-semibold text-slate-900">Verifikasi Dua Faktor</h1>
          <p className="mt-1 mb-4 text-sm text-slate-500">
            2FA wajib untuk Sysadmin (ROL-05). Gunakan aplikasi authenticator (Google Authenticator, 1Password,
            Authy).
          </p>
          <MfaPanel hasVerifiedFactor={verified.length > 0} />
        </div>
      </div>
    </main>
  );
}
