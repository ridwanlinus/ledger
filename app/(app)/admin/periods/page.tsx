import { requireSysadmin } from "@/lib/auth";
import { setPeriodStatus } from "@/lib/actions/admin";
import { MONTHS, currentPeriod, formatDateTime } from "@/lib/format";
import { Badge, Card, EmptyState, Flash, Notice, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function PeriodsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string; year?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireSysadmin();
  const now = currentPeriod();
  const year = Number(sp.year) || now.year;

  const [{ data: periods }, { data: regions }] = await Promise.all([
    supabase
      .from("periods")
      .select("*, regions(region_code,name)")
      .eq("period_year", year)
      .order("period_month", { ascending: false }),
    supabase.from("regions").select("id,region_code,name").order("region_code", { nullsFirst: false }),
  ]);

  return (
    <div>
      <PageHeader
        title="Periode & Cut-off"
        description="Periode terkunci menolak input, edit, dan import. Pembukaan kembali hanya oleh Sysadmin (AKN-02)."
      />

      <Flash error={sp.error} ok={sp.ok} />

      <Notice tone="slate">
        Koreksi transaksi pada periode terkunci dilakukan dengan jurnal balik di periode berjalan (INT-02). Setiap
        kunci/buka periode tercatat di audit log (INT-04).
      </Notice>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <SectionTitle hint="AKN-02">Kunci / buka periode</SectionTitle>
          <form action={setPeriodStatus} className="space-y-2">
            <div>
              <label className="label" htmlFor="year">
                Tahun
              </label>
              <input id="year" name="year" type="number" defaultValue={year} className="input" required />
            </div>
            <div>
              <label className="label" htmlFor="month">
                Bulan
              </label>
              <select id="month" name="month" className="input" defaultValue={now.month}>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="region_id">
                Cakupan
              </label>
              <select id="region_id" name="region_id" className="input">
                <option value="">Global (semua daerah)</option>
                {(regions ?? [])
                  .filter((r: Record<string, unknown>) => r.region_code)
                  .map((r: Record<string, unknown>) => (
                    <option key={String(r.id)} value={String(r.id)}>
                      {String(r.region_code)} — {String(r.name)}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="status">
                Status
              </label>
              <select id="status" name="status" className="input">
                <option value="LOCKED">LOCKED (tutup)</option>
                <option value="OPEN">OPEN (buka)</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="note">
                Catatan
              </label>
              <input id="note" name="note" className="input" placeholder="alasan / dasar" />
            </div>
            <button className="btn-primary w-full">Terapkan</button>
          </form>
        </Card>

        <Card className="lg:col-span-2" bodyClassName="p-0">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Status periode {year}</h2>
            <form className="flex items-center gap-1">
              <input name="year" type="number" defaultValue={year} className="input w-24 py-1 text-xs" />
              <button className="btn-secondary px-2 py-1 text-xs">Lihat</button>
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Bulan</th>
                  <th className="th">Cakupan</th>
                  <th className="th">Status</th>
                  <th className="th">Dikunci</th>
                  <th className="th">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {(periods ?? []).map((p: Record<string, unknown>) => (
                  <tr key={String(p.id)} className="border-b border-slate-50 last:border-0">
                    <td className="td">{MONTHS[Number(p.period_month) - 1]}</td>
                    <td className="td text-xs">
                      {p.region_id
                        ? ((p.regions as { region_code?: string } | null)?.region_code ?? "-")
                        : "GLOBAL"}
                    </td>
                    <td className="td">
                      {p.status === "LOCKED" ? <Badge tone="red">LOCKED</Badge> : <Badge tone="green">OPEN</Badge>}
                    </td>
                    <td className="td text-xs text-slate-500">
                      {p.locked_at ? formatDateTime(String(p.locked_at)) : "—"}
                    </td>
                    <td className="td max-w-[220px] truncate text-xs text-slate-500">{String(p.note ?? "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!periods?.length ? (
              <EmptyState>Belum ada periode terkunci pada tahun ini. Periode tanpa baris dianggap OPEN.</EmptyState>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
