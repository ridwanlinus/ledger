import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { getRegionContext, regionLabel } from "@/lib/region";
import { signOutAction } from "@/lib/actions/auth";
import { MobileNav, SidebarNav } from "@/components/nav";
import { RegionSwitcher } from "@/components/region-switcher";
import { Badge } from "@/components/ui";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await requireAuth();

  if (profile.must_change_password) redirect("/change-password");

  if (profile.role === "SYSADMIN") {
    const [{ data: factors }, { data: aal }] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    const verified = (factors?.totp ?? []).some((f) => f.status === "verified");
    if (!verified || aal?.currentLevel !== "aal2") redirect("/mfa");
  }

  const region = await getRegionContext(profile);
  const isPIC = profile.role === "PIC";

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex lg:h-screen lg:sticky lg:top-0">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-xs font-bold text-white">
            PK
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-slate-900">PK Ledger</div>
            <div className="text-[11px] text-slate-400">General Ledger</div>
          </div>
        </div>

        <SidebarNav role={profile.role} />

        <div className="border-t border-slate-200 p-3">
          <div className="truncate text-sm font-medium text-slate-800">{profile.full_name}</div>
          <div className="truncate text-[11px] text-slate-400">{profile.email}</div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <Badge tone={isPIC ? "teal" : "blue"}>{isPIC ? "PIC" : "SYSADMIN"}</Badge>
          </div>
          <form action={signOutAction} className="mt-2">
            <button className="btn-ghost w-full justify-start px-1 py-1 text-xs text-slate-500">
              Keluar
            </button>
          </form>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="flex items-center gap-2 lg:hidden">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-teal-700 text-[10px] font-bold text-white">
                  PK
                </span>
              </Link>
              <div>
                <div className="text-sm font-semibold text-slate-900">{regionLabel(region.region)}</div>
                <div className="text-[11px] text-slate-400">
                  {region.region?.region_code
                    ? `Daerah ${region.region.region_code}`
                    : isPIC
                      ? "Daerah Anda"
                      : "Agregat 21 daerah — hanya Sysadmin (ISO-06)"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!isPIC ? <RegionSwitcher regions={region.regions} activeId={region.regionId} /> : null}
              <form action={signOutAction} className="lg:hidden">
                <button className="btn-ghost px-2 py-1 text-xs">Keluar</button>
              </form>
            </div>
          </div>
          <MobileNav role={profile.role} />
        </header>

        <main className="mx-auto max-w-[1400px] p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
