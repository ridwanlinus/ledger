"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Enrolled = { factorId: string; qr: string; secret: string };

export function MfaPanel({ hasVerifiedFactor }: { hasVerifiedFactor: boolean }) {
  const supabase = createClient();
  const [enrolled, setEnrolled] = useState<Enrolled | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function enroll() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `PK Ledger ${new Date().toISOString().slice(0, 10)}`,
    });
    setBusy(false);
    if (error || !data) {
      setError(error?.message ?? "Gagal memulai pendaftaran 2FA.");
      return;
    }
    setEnrolled({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function verify() {
    if (!enrolled) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: enrolled.factorId,
      code: code.trim(),
    });
    setBusy(false);
    if (error) {
      setError("Kode tidak valid atau kedaluwarsa. Coba lagi.");
      return;
    }
    window.location.href = "/dashboard";
  }

  return (
    <div className="space-y-4">
      {!hasVerifiedFactor && !enrolled ? (
        <div className="space-y-3">
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
            Belum ada authenticator terdaftar. Daftarkan sekarang untuk melanjutkan.
          </p>
          <button onClick={enroll} disabled={busy} className="btn-primary w-full">
            {busy ? "Menyiapkan…" : "Daftarkan authenticator"}
          </button>
        </div>
      ) : null}

      {enrolled ? (
        <div className="space-y-3">
          <div className="flex justify-center rounded-lg border border-slate-200 bg-white p-3">
            {/* Supabase returns a data:image/svg+xml QR code */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enrolled.qr} alt="QR authenticator" className="h-44 w-44" />
          </div>
          <div>
            <div className="label">Atau masukkan kunci manual</div>
            <code className="block break-all rounded bg-slate-100 px-2 py-1.5 text-xs text-slate-700">
              {enrolled.secret}
            </code>
          </div>
        </div>
      ) : null}

      {hasVerifiedFactor || enrolled ? (
        <div className="space-y-2">
          <label className="label" htmlFor="code">
            Kode 6 digit
          </label>
          <input
            id="code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            className="input text-center text-lg tracking-[0.4em]"
            placeholder="000000"
          />
          <button onClick={verify} disabled={busy || code.length !== 6} className="btn-primary w-full">
            {busy ? "Memverifikasi…" : "Verifikasi"}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</p>
      ) : null}
    </div>
  );
}
