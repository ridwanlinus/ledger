import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { ChangePasswordForm } from "./form";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const { profile } = await requireAuth();
  if (!profile.must_change_password) redirect("/dashboard");

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md">
        <div className="card p-6">
          <h1 className="text-lg font-semibold text-slate-900">Ganti Password</h1>
          <p className="mt-1 mb-4 text-sm text-slate-500">
            Login pertama mewajibkan penggantian password (ROL-05). Minimal 12 karakter, kombinasi huruf besar,
            huruf kecil, dan angka.
          </p>
          <ChangePasswordForm />
        </div>
      </div>
    </main>
  );
}
