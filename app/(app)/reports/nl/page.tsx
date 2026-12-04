import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext, regionLabel } from "@/lib/region";
import { loadTrialBalance } from "@/lib/report-data";
import { rollups, tbNumber } from "@/lib/reports";
import { currentPeriod, money, monthName } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";
import { PeriodFilter } from "@/components/period-filter";
import type { TrialBalanceRow } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function TrialBalancePage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; zero?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const now = currentPeriod();
  const year = Number(sp.year) || now.year;
  const month = Number(sp.month) || now.month;
  const showZero = sp.zero === "1";

  const rows = await loadTrialBalance(supabase, region.regionId, year, month);
  const totals = rollups(rows);
  const posting = rows.filter((r) => r.is_posting);
  const debitTotal = posting.reduce((s, r) => s + tbNumber(r, "mut_debit"), 0);
  const creditTotal = posting.reduce((s, r) => s + tbNumber(r, "mut_credit"), 0);
  const linked = Math.abs(debitTotal - creditTotal) < 0.01;

  const visible = rows.filter((row) => {
    if (showZero) return true;
    if (!row.is_posting && !row.parent_code) return true;
    const t = totals.get(row.coa_code);
    if (!t) return false;
    return (
      Math.abs(t.ending) >= 0.005 ||
      Math.abs(t.mut_debit) >= 0.005 ||
      Math.abs(t.mut_credit) >= 0.005 ||
      Math.abs(t.opening) >= 0.005 ||
      row.level !== "POSTING"
    );
  });

  const indent = (row: TrialBalanceRow) =>
    row.level === "H1" ? "pl-0 font-semibold" : row.level === "H2" ? "pl-3 font-medium" : row.level === "H3" ? "pl-6" : "pl-9";

  return (
    <div>
      <PageHeader title="Neraca Lajur" description={`${regionLabel(region.region)} · ${monthName(month)} ${year}`}>
        <Link href={`/reports/nl?year=${year}&month=${month}&zero=${showZero ? "0" : "1"}`} className="btn-secondary">
          {showZero ? "Sembunyikan nol" : "Tampilkan nol"}
        </Link>
        <a href={`/api/export?type=nl&year=${year}&month=${month}`} className="btn-secondary">
          Unduh Excel
        </a>
        <Link href="/reports/bs" className="btn-secondary">
          Neraca
        </Link>
      </PageHeader>

      <Card className="mb-4" bodyClassName="p-3">
        <PeriodFilter year={year} month={month} />
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {linked ? <Badge tone="green">Mutasi seimbang</Badge> : <Badge tone="red">Mutasi tidak seimbang</Badge>}
        <span className="text-xs text-slate-500">
          Debit {money(debitTotal)} · Kredit {money(creditTotal)}
        </span>
      </div>

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="report w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">Kode</th>
                <th className="th min-w-[260px]">Nama Akun</th>
                <th className="th">Klasifikasi</th>
                <th className="th num">Saldo Awal</th>
                <th className="th num">Mutasi Debit</th>
                <th className="th num">Mutasi Kredit</th>
                <th className="th num">Saldo Akhir</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const t = totals.get(row.coa_code);
                const header = !row.is_posting;
                return (
                  <tr key={row.coa_code} className={`border-b border-slate-50 ${header ? "bg-slate-50/60" : ""}`}>
                    <td className="td font-mono text-xs text-slate-500">{row.coa_code}</td>
                    <td className={`td ${indent(row)} ${header ? "text-slate-900" : ""}`}>{row.coa_name}</td>
                    <td className="td text-[11px] text-slate-400">{row.classification ?? ""}</td>
                    <td className="td num">{t ? money(t.opening) : ""}</td>
                    <td className="td num">{t ? money(t.mut_debit) : ""}</td>
                    <td className="td num">{t ? money(t.mut_credit) : ""}</td>
                    <td className="td num font-medium">{t ? money(t.ending) : ""}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
                <td className="td" colSpan={4}>
                  Total mutasi akun posting
                </td>
                <td className="td num">{money(debitTotal)}</td>
                <td className="td num">{money(creditTotal)}</td>
                <td className="td num">{money(debitTotal - creditTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        Saldo awal = akumulasi jurnal sebelum periode. Header menampilkan rollup akun di bawahnya. Neraca seimbang
        diuji pada halaman Neraca (AKN-03).
      </p>
    </div>
  );
}
