import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext, regionLabel } from "@/lib/region";
import { loadPoSummary, loadTrialBalance } from "@/lib/report-data";
import { natural, postingRows, summarize, sumEnding, tbNumber } from "@/lib/reports";
import { currentPeriod, formatDate, money, periodLabel } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader, SectionTitle, Stat } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const { year, month } = currentPeriod();
  const period = periodLabel(year, month);

  const [tb, poSummary] = await Promise.all([
    loadTrialBalance(supabase, region.regionId, year, month),
    loadPoSummary(supabase, region.regionId),
  ]);
  const summary = summarize(tb);

  let recentQuery = supabase
    .from("journals")
    .select("id,journal_no,journal_date,description,source,region_id,regions(region_code)")
    .eq("status", "POSTED")
    .order("journal_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(8);
  if (region.regionId) recentQuery = recentQuery.eq("region_id", region.regionId);

  let draftQuery = supabase
    .from("cash_entries")
    .select("id", { count: "exact", head: true })
    .eq("status", "DRAFT");
  if (region.regionId) draftQuery = draftQuery.eq("region_id", region.regionId);

  const [{ data: recent }, { count: draftCount }, { data: periodRow }] = await Promise.all([
    recentQuery,
    draftQuery,
    supabase
      .from("periods")
      .select("status")
      .eq("period_year", year)
      .eq("period_month", month)
      .is("region_id", region.regionId)
      .maybeSingle(),
  ]);

  const cash = sumEnding(tb, "1-11");
  const receivables = sumEnding(tb, "1-12");
  const balanced = Math.abs(summary.balanceDifference) < 0.01;

  return (
    <div>
      <PageHeader
        title="Dasbor"
        description={`${regionLabel(region.region)} · periode ${period}`}
      >
        {periodRow?.status === "LOCKED" ? <Badge tone="red">Periode terkunci</Badge> : <Badge tone="green">Periode terbuka</Badge>}
        {profile.role === "SYSADMIN" ? <Badge tone="blue">Konsolidasi (ISO-06)</Badge> : null}
        {draftCount ? <Badge tone="amber">{draftCount} draft belum dijurnal</Badge> : null}
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Kas & Bank" value={money(cash)} hint="Akun 1-11x (KAS-01)" tone={cash < 0 ? "red" : "slate"} />
        <Stat label="Piutang Principal" value={money(receivables)} hint="Akun 1-12x (EVT-06)" />
        <Stat label="Pendapatan (MTD)" value={money(summary.revenue)} hint={`Penjualan ${period}`} tone="green" />
        <Stat
          label="Laba Bersih (MTD)"
          value={money(summary.netProfit)}
          hint={balanced ? "Neraca seimbang" : "Ada selisih — periksa laporan"}
          tone={summary.netProfit < 0 ? "red" : "teal"}
        />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <SectionTitle hint={<Link href="/journals" className="link text-xs">Semua jurnal</Link>}>
            Jurnal terbaru
          </SectionTitle>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="th">Tanggal</th>
                  <th className="th">No. Jurnal</th>
                  <th className="th">Keterangan</th>
                  {profile.role === "SYSADMIN" ? <th className="th">Daerah</th> : null}
                  <th className="th">Sumber</th>
                </tr>
              </thead>
              <tbody>
                {(recent ?? []).map((j: Record<string, unknown>) => (
                  <tr key={String(j.id)} className="border-b border-slate-50 last:border-0">
                    <td className="td">{formatDate(String(j.journal_date))}</td>
                    <td className="td">
                      <Link href={`/journals/${j.id}`} className="link font-medium">
                        {String(j.journal_no)}
                      </Link>
                    </td>
                    <td className="td max-w-[320px] truncate">{String(j.description ?? "-")}</td>
                    {profile.role === "SYSADMIN" ? (
                      <td className="td">{(j.regions as { region_code?: string } | null)?.region_code ?? "-"}</td>
                    ) : null}
                    <td className="td text-xs text-slate-500">{String(j.source)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!recent?.length ? <EmptyState>Belum ada jurnal pada daerah ini.</EmptyState> : null}
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <SectionTitle>Ringkasan laba rugi</SectionTitle>
            <dl className="space-y-1.5 text-sm">
              {[
                ["Penjualan", summary.revenue],
                ["HPP", -summary.cogs],
                ["Laba kotor", summary.grossProfit],
                ["Biaya admin", -summary.admin],
                ["Laba operasi", summary.operatingProfit],
                ["Pendapatan lain", summary.otherIncome],
                ["Biaya lain", -summary.otherExpense],
                ["Laba bersih", summary.netProfit],
              ].map(([label, value], i) => (
                <div
                  key={String(label)}
                  className={`flex items-baseline justify-between gap-2 ${
                    i === 7 ? "mt-2 border-t border-slate-200 pt-2 font-semibold text-slate-900" : ""
                  }`}
                >
                  <dt className={i === 7 ? "" : "text-slate-500"}>{label}</dt>
                  <dd className="tabular-nums">{money(Number(value))}</dd>
                </div>
              ))}
            </dl>
            <Link href="/reports/is" className="link mt-3 inline-block text-xs">
              Buka laporan lengkap →
            </Link>
          </Card>

          <Card>
            <SectionTitle hint={<Link href="/reports/bs" className="link text-xs">Neraca</Link>}>
              Posisi keuangan
            </SectionTitle>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Total aktiva</dt>
                <dd className="tabular-nums">{money(summary.totalAssets)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Total hutang</dt>
                <dd className="tabular-nums">{money(summary.totalLiabilities)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Modal</dt>
                <dd className="tabular-nums">{money(summary.totalEquity)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Laba tahun berjalan</dt>
                <dd className="tabular-nums">{money(summary.currentProfit)}</dd>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-semibold">
                <dt>Selisih</dt>
                <dd className={balanced ? "tabular-nums text-emerald-700" : "tabular-nums text-rose-700"}>
                  {money(summary.balanceDifference)}
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>

      {poSummary.length ? (
        <Card className="mt-4">
          <SectionTitle hint={<Link href="/po" className="link text-xs">PO Progress</Link>}>
            Status PO & piutang per daerah
          </SectionTitle>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="th">Daerah</th>
                  <th className="th num">Belum bayar</th>
                  <th className="th num">Sebagian</th>
                  <th className="th num">Lunas</th>
                  <th className="th num">Nilai belum lunas</th>
                </tr>
              </thead>
              <tbody>
                {poSummary.map((row: Record<string, unknown>) => (
                  <tr key={String(row.region_id)} className="border-b border-slate-50 last:border-0">
                    <td className="td">{String(row.region_name ?? row.region_code ?? "-")}</td>
                    <td className="td num">{String(row.belum ?? 0)}</td>
                    <td className="td num">{String(row.sebagian ?? 0)}</td>
                    <td className="td num">{String(row.lunas ?? 0)}</td>
                    <td className="td num">{money(Number(row.nilai_belum_lunas ?? 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/cash-book" className="btn-primary">
          Input Buku Kas
        </Link>
        <Link href="/import" className="btn-secondary">
          Import Excel
        </Link>
        <Link href="/reports/nl" className="btn-secondary">
          Neraca Lajur
        </Link>
        <Link href="/tax" className="btn-secondary">
          Rekap Pajak
        </Link>
      </div>
    </div>
  );
}
