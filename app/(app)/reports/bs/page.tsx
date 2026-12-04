import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext, regionLabel } from "@/lib/region";
import { loadTrialBalance } from "@/lib/report-data";
import { natural, postingRows, summarize, sumEnding, tbNumber } from "@/lib/reports";
import { currentPeriod, money, monthName } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";
import { PeriodFilter } from "@/components/period-filter";
import type { TrialBalanceRow } from "@/lib/types";

export const dynamic = "force-dynamic";

function Group({
  title,
  rows,
  total,
}: {
  title: string;
  rows: TrialBalanceRow[];
  total: number;
}) {
  return (
    <div className="mb-4">
      <div className="mb-1 flex items-baseline justify-between border-b border-slate-200 pb-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
        <span className="text-sm font-semibold tabular-nums text-slate-800">{money(total)}</span>
      </div>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={row.coa_code} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-slate-600">
              <span className="mr-1.5 font-mono text-[10px] text-slate-400">{row.coa_code}</span>
              {row.coa_name}
            </span>
            <span className="tabular-nums">{money(natural(row, tbNumber(row, "ending")))}</span>
          </li>
        ))}
        {!rows.length ? <li className="text-xs text-slate-400">Tidak ada saldo.</li> : null}
      </ul>
    </div>
  );
}

export default async function BalanceSheetPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const now = currentPeriod();
  const year = Number(sp.year) || now.year;
  const month = Number(sp.month) || now.month;

  const rows = await loadTrialBalance(supabase, region.regionId, year, month);
  const summary = summarize(rows);
  const balanced = Math.abs(summary.balanceDifference) < 0.01;

  const currentAssets = postingRows(rows, "1-1").filter((r) => tbNumber(r, "ending") !== 0);
  const fixedAssets = postingRows(rows, "1-2").filter((r) => tbNumber(r, "ending") !== 0);
  const otherAssets = postingRows(rows, "1-3").filter((r) => tbNumber(r, "ending") !== 0);
  const currentLiab = postingRows(rows, "2-2").filter((r) => tbNumber(r, "ending") !== 0);
  const longLiab = postingRows(rows, "2-3").filter((r) => tbNumber(r, "ending") !== 0);
  const equity = postingRows(rows, "3-").filter((r) => tbNumber(r, "ending") !== 0);

  return (
    <div>
      <PageHeader title="Neraca" description={`${regionLabel(region.region)} · per ${monthName(month)} ${year}`}>
        <Link href={`/api/export?type=bs&year=${year}&month=${month}`} className="btn-secondary">
          Unduh Excel
        </Link>
      </PageHeader>

      <Card className="mb-4" bodyClassName="p-3">
        <PeriodFilter year={year} month={month} />
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {balanced ? <Badge tone="green">Aktiva = Hutang + Modal</Badge> : <Badge tone="red">Neraca tidak seimbang</Badge>}
        <span className="text-xs text-slate-500">Selisih {money(summary.balanceDifference)}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-baseline justify-between border-b-2 border-slate-800 pb-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900">Aktiva</h2>
            <span className="text-base font-bold tabular-nums">{money(summary.totalAssets)}</span>
          </div>
          <Group title="Aktiva Lancar" rows={currentAssets} total={sumEnding(rows, "1-1")} />
          <Group title="Aktiva Tetap" rows={fixedAssets} total={sumEnding(rows, "1-2")} />
          <Group title="Aktiva Lain" rows={otherAssets} total={sumEnding(rows, "1-3")} />
        </Card>

        <Card>
          <div className="mb-3 flex items-baseline justify-between border-b-2 border-slate-800 pb-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900">Hutang & Modal</h2>
            <span className="text-base font-bold tabular-nums">
              {money(summary.totalLiabilities + summary.totalEquity + summary.currentProfit)}
            </span>
          </div>
          <Group
            title="Hutang Lancar"
            rows={currentLiab}
            total={currentLiab.reduce((s, r) => s + natural(r, tbNumber(r, "ending")), 0)}
          />
          <Group
            title="Hutang Jangka Panjang"
            rows={longLiab}
            total={longLiab.reduce((s, r) => s + natural(r, tbNumber(r, "ending")), 0)}
          />
          <Group
            title="Modal"
            rows={equity}
            total={equity.reduce((s, r) => s + natural(r, tbNumber(r, "ending")), 0)}
          />
          <div className="mb-1 flex items-baseline justify-between border-b border-slate-200 pb-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Laba Tahun Berjalan (komputasi)
            </h3>
            <span className="text-sm font-semibold tabular-nums text-slate-800">{money(summary.currentProfit)}</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Akun 4-xxx s.d. 9-xxx belum ditutup ke 3-030; laba dihitung otomatis agar neraca seimbang.
          </p>
        </Card>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Total Aktiva</div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums">{money(summary.totalAssets)}</div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Total Hutang</div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums">{money(summary.totalLiabilities)}</div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Modal + Laba</div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums">
            {money(summary.totalEquity + summary.currentProfit)}
          </div>
        </div>
      </div>
    </div>
  );
}
