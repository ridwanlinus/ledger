"use client";

import { useActionState } from "react";
import { changePassword } from "@/lib/actions/auth";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, {} as { error?: string });

  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label" htmlFor="password">
          Password baru
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={12}
          autoComplete="new-password"
          className="input"
        />
      </div>
      <div>
        <label className="label" htmlFor="confirm">
          Ulangi password baru
        </label>
        <input
          id="confirm"
          name="confirm"
          type="password"
          required
          minLength={12}
          autoComplete="new-password"
          className="input"
        />
      </div>
      {state?.error ? (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{state.error}</p>
      ) : null}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Menyimpan…" : "Simpan password"}
      </button>
    </form>
  );
}
