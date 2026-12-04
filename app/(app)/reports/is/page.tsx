import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext, regionLabel } from "@/lib/region";
import { loadTrialBalance } from "@/lib/report-data";
import { natural, postingRows, summarize, tbNumber } from "@/lib/reports";
import { currentPeriod, money, monthName } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { PeriodFilter } from "@/components/period-filter";
import type { TrialBalanceRow } from "@/lib/types";

export const dynamic = "force-dynamic";

function Line({ row }: { row: TrialBalanceRow }) {
  return (
    <li className="flex items-baseline justify-between gap-3 text-sm">
      <span className="truncate text-slate-600">
        <span className="mr-1.5 font-mono text-[10px] text-slate-400">{row.coa_code}</span>
        {row.coa_name}
      </span>
      <span className="tabular-nums">{money(natural(row, tbNumber(row, "ending")))}</span>
    </li>
  );
}

function Subtotal({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div
      className={`mt-2 flex items-baseline justify-between border-t pt-2 ${
        strong ? "border-slate-300 text-base font-bold text-slate-900" : "border-slate-200 text-sm font-semibold"
      }`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{money(value)}</span>
    </div>
  );
}

function Block({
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
        <span className="text-sm font-semibold tabular-nums">{money(total)}</span>
      </div>
      <ul className="space-y-1">
        {rows.map((row) => (
          <Line key={row.coa_code} row={row} />
        ))}
        {!rows.length ? <li className="text-xs text-slate-400">Tidak ada mutasi.</li> : null}
      </ul>
    </div>
  );
}

export default async function IncomeStatementPage({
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
  const s = summarize(rows);

  const revenueRows = postingRows(rows, "4-").filter((r) => tbNumber(r, "ending") !== 0);
  const cogsRows = postingRows(rows, "5-").filter((r) => tbNumber(r, "ending") !== 0);
  const adminRows = postingRows(rows, "6-").filter((r) => tbNumber(r, "ending") !== 0);
  const otherIncomeRows = postingRows(rows, "8-").filter((r) => tbNumber(r, "ending") !== 0);
  const otherExpenseRows = postingRows(rows, "9-").filter((r) => tbNumber(r, "ending") !== 0);

  return (
    <div>
      <PageHeader title="Rugi Laba" description={`${regionLabel(region.region)} · ${monthName(month)} ${year}`}>
        <Link href={`/api/export?type=is&year=${year}&month=${month}`} className="btn-secondary">
          Unduh Excel
        </Link>
      </PageHeader>

      <Card className="mb-4" bodyClassName="p-3">
        <PeriodFilter year={year} month={month} />
      </Card>

      <Card className="max-w-3xl">
        <Block title="Pendapatan" rows={revenueRows} total={s.revenue} />
        <Block title="Harga Pokok Penjualan" rows={cogsRows} total={s.cogs} />
        <Subtotal label="Laba Kotor" value={s.grossProfit} />
        <div className="mt-4">
          <Block title="Biaya Administrasi & Umum" rows={adminRows} total={s.admin} />
        </div>
        <Subtotal label="Laba Operasi" value={s.operatingProfit} />
        <div className="mt-4">
          <Block title="Pendapatan Lain-lain" rows={otherIncomeRows} total={s.otherIncome} />
          <Block title="Biaya Lain-lain" rows={otherExpenseRows} total={s.otherExpense} />
        </div>
        <Subtotal label="Laba Bersih" value={s.netProfit} strong />
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        Disusun dari saldo akun 4-xxx s.d. 9-xxx pada periode terpilih. Tidak ada eliminasi antar daerah (AKN-04).
      </p>
    </div>
  );
}
