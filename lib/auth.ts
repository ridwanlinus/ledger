import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { isConfigured } from "./supabase/config";
import type { Profile } from "./types";

export type AuthContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  email: string | null;
  profile: Profile;
};

/**
 * Loads the current user + profile. Region always comes from the database row
 * bound to the authenticated user — never from the request (ISO-02).
 */
export const requireAuth = cache(async (): Promise<AuthContext> => {
  if (!isConfigured()) redirect("/setup");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("users")
    .select("id,email,full_name,role,region_id,is_active,must_change_password,last_login_at")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !data) redirect("/login?error=profil");
  const profile = data as Profile;
  if (!profile.is_active) {
    await supabase.auth.signOut();
    redirect("/login?error=nonaktif");
  }

  return { supabase, userId: user.id, email: user.email ?? null, profile };
});

export async function requireSysadmin(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (ctx.profile.role !== "SYSADMIN") notFound();
  return ctx;
}

export function isSysadmin(profile: Profile): boolean {
  return profile.role === "SYSADMIN";
}

/**
 * PIC is pinned to its own region. SYSADMIN may pass ?region=<uuid> for any
 * region, or omit it for consolidated views (ISO-06).
 */
export function resolveRegionId(profile: Profile, requested: string | null | undefined): string | null {
  if (profile.role === "PIC") return profile.region_id;
  return requested && requested.length === 36 ? requested : null;
}

export function assertRegionAccess(profile: Profile, regionId: string) {
  if (profile.role === "PIC" && profile.region_id !== regionId) notFound();
}

export async function requireRegionId(profile: Profile, requested: string | null | undefined) {
  const regionId = resolveRegionId(profile, requested);
  if (!regionId) notFound();
  return regionId;
}
