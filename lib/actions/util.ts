import { redirect } from "next/navigation";

export function safePath(input: string | null | undefined, fallback: string): string {
  if (!input) return fallback;
  if (!input.startsWith("/") || input.startsWith("//")) return fallback;
  return input;
}

export function withQuery(path: string, params: Record<string, string | undefined>): string {
  const url = new URL(path, "http://local");
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    url.searchParams.set(key, value);
  }
  const qs = url.searchParams.toString();
  return `${url.pathname}${qs ? `?${qs}` : ""}`;
}

/** Redirect back to a page with a human-readable error (never throws silently). */
export function fail(path: string, message: string): never {
  redirect(withQuery(path, { error: message }));
}

export function succeed(path: string, message: string): never {
  redirect(withQuery(path, { ok: message }));
}

/** DB messages are already Indonesian; trim noise from Postgres. */
export function dbMessage(message: string): string {
  return message.replace(/^ERROR:\s*/i, "").replace(/\s*CONTEXT:.*$/s, "").trim();
}
