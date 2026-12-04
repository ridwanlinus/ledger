import "server-only";
import { cookies } from "next/headers";
import { requireAuth } from "./auth";
import type { Profile, Region } from "./types";

export const REGION_COOKIE = "pk_region";

export type RegionContext = {
  regionId: string | null;
  region: Region | null;
  regions: Region[];
  consolidated: boolean;
};

/**
 * Resolves the active region server-side. PIC is pinned to its own region
 * (ISO-02); SYSADMIN may switch region or work consolidated (ISO-06).
 */
export async function getRegionContext(profile: Profile): Promise<RegionContext> {
  const supabase = await (await import("./supabase/server")).createClient();
  const { data } = await supabase
    .from("regions")
    .select("id,region_code,name,tax_id,nitku,address,is_active,is_placeholder,opening_balance_date")
    .order("region_code", { ascending: true, nullsFirst: false });

  const regions = (data ?? []) as Region[];

  if (profile.role === "PIC") {
    const region = regions.find((r) => r.id === profile.region_id) ?? null;
    return {
      regionId: profile.region_id,
      region,
      regions: region ? [region] : [],
      consolidated: false,
    };
  }

  const store = await cookies();
  const selected = store.get(REGION_COOKIE)?.value ?? "";
  const region = regions.find((r) => r.id === selected) ?? null;

  return {
    regionId: region?.id ?? null,
    region,
    regions,
    consolidated: !region,
  };
}

export async function requireRegionPage() {
  const ctx = await requireAuth();
  const region = await getRegionContext(ctx.profile);
  return { ...ctx, ...region };
}

export function regionLabel(region: Region | null): string {
  if (!region) return "Konsolidasi Semua Daerah";
  return `${region.name}${region.region_code ? ` (${region.region_code})` : ""}`;
}
