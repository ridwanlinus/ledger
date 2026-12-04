import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import { loadLedger } from "@/lib/report-data";
import { currentPeriod, formatDate, money, monthName } from "@/lib/format";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { PeriodFilter } from "@/components/period-filter";

export const dynamic = "force-dynamic";

export default async function LedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; coa?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const now = currentPeriod();
  const year = Number(sp.year) || now.year;
  const month = Number(sp.month) || now.month;

  const { data: coaList } = await supabase
    .from("coa")
    .select("code,name")
    .eq("is_posting", true)
    .eq("is_active", true)
    .order("code");

  const coa = sp.coa || (coaList?.[0]?.code as string | undefined) || "";
  const rows = coa ? ((await loadLedger(supabase, region.regionId, year, month, coa)) as {
    journal_id: string;
    journal_no: string;
    journal_date: string;
    description: string | null;
    coa_code: string;
    debit: number;
    credit: number;
    event_code: string | null;
    source: string;
    balance: number;
  }[]) : [];

  const coaName = (coaList ?? []).find((c: { code: string }) => c.code === coa)?.name ?? "";
  const totalDebit = rows.reduce((s, r) => s + Number(r.debit), 0);
  const totalCredit = rows.reduce((s, r) => s + Number(r.credit), 0);
  const opening = rows.length ? Number(rows[0].balance) - Number(rows[0].debit) + Number(rows[0].credit) : 0;

  return (
    <div>
      <PageHeader title="Buku Besar" description="Mutasi per akun dengan saldo berjalan (AKN-03).">
        <Link href={`/api/export?type=ledger&year=${year}&month=${month}&coa=${coa}`} className="btn-secondary">
          Unduh Excel
        </Link>
      </PageHeader>

      <Card className="mb-4" bodyClassName="p-3">
        <form className="flex flex-wrap items-end gap-2">
          <PeriodFilter
            year={year}
            month={month}
            extra={
              <div>
                <label className="label" htmlFor="coa">
                  Akun
                </label>
                <select id="coa" name="coa" defaultValue={coa} className="input w-72">
                  {(coaList ?? []).map((c: { code: string; name: string }) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
              </div>
            }
          />
        </form>
      </Card>

      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 p-4">
          <div>
            <div className="font-mono text-xs text-slate-500">{coa}</div>
            <div className="text-sm font-semibold text-slate-900">{coaName}</div>
          </div>
          <div className="text-xs text-slate-500">
            Saldo awal {money(opening)} · {monthName(month)} {year}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Tanggal</th>
                <th className="th">No. Jurnal</th>
                <th className="th">Keterangan</th>
                <th className="th">Kode Event</th>
                <th className="th num">Debit</th>
                <th className="th num">Kredit</th>
                <th className="th num">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={`${row.journal_id}-${i}`} className="border-b border-slate-50 last:border-0">
                  <td className="td">{formatDate(row.journal_date)}</td>
                  <td className="td">
                    <Link href={`/journals/${row.journal_id}`} className="link font-mono text-xs">
                      {row.journal_no}
                    </Link>
                  </td>
                  <td className="td max-w-[360px] truncate">{row.description ?? "-"}</td>
                  <td className="td font-mono text-xs">{row.event_code ?? "-"}</td>
                  <td className="td num">{Number(row.debit) ? money(row.debit) : ""}</td>
                  <td className="td num">{Number(row.credit) ? money(row.credit) : ""}</td>
                  <td className="td num">{money(row.balance)}</td>
                </tr>
              ))}
              {rows.length ? (
                <tr className="bg-slate-50 font-semibold">
                  <td className="td" colSpan={4}>
                    Total mutasi
                  </td>
                  <td className="td num">{money(totalDebit)}</td>
                  <td className="td num">{money(totalCredit)}</td>
                  <td className="td num">{money(rows[rows.length - 1].balance)}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
          {!rows.length ? <EmptyState>Tidak ada mutasi pada periode ini.</EmptyState> : null}
        </div>
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        Menampilkan {rows.length} baris jurnal · sumber: buku kas, import, dan jurnal balik.
      </p>
    </div>
  );
}
