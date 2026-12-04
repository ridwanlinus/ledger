"use client";

import { useActionState } from "react";
import { signIn } from "@/lib/actions/auth";

const messages: Record<string, string> = {
  profil: "Profil pengguna tidak ditemukan. Hubungi Sysadmin.",
  nonaktif: "Akun dinonaktifkan. Hubungi Sysadmin.",
};

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, action, pending] = useActionState(signIn, {} as { error?: string });
  const error = state?.error ?? (initialError ? messages[initialError] : undefined);

  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label" htmlFor="email">
          Email
        </label>
        <input id="email" name="email" type="email" required autoComplete="username" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="input"
        />
      </div>

      {error ? (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</p>
      ) : null}

      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Memproses…" : "Masuk"}
      </button>
    </form>
  );
}
