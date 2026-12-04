import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import { currentPeriod, formatDate, money, monthBounds, monthName } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function JournalsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; source?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const now = currentPeriod();
  const year = Number(sp.year) || now.year;
  const month = Number(sp.month) || now.month;
  const { from, to } = monthBounds(year, month);

  let query = supabase
    .from("journals")
    .select("id,journal_no,journal_date,description,source,status,region_id,event_code,regions(region_code),journal_lines(debit,credit)")
    .gte("journal_date", from)
    .lte("journal_date", to)
    .order("journal_date", { ascending: false })
    .order("journal_no", { ascending: false })
    .limit(300);

  if (region.regionId) query = query.eq("region_id", region.regionId);
  if (sp.source) query = query.eq("source", sp.source);

  const { data, error } = await query;

  return (
    <div>
      <PageHeader title="Jurnal" description="Jurnal double-entry otomatis dari buku kas dan import (AKN-01).">
        <Link href={`/api/export?type=journals&year=${year}&month=${month}`} className="btn-secondary">
          Unduh Excel
        </Link>
      </PageHeader>

      <Card className="mb-4" bodyClassName="p-3">
        <form className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="month">
              Bulan
            </label>
            <select id="month" name="month" defaultValue={month} className="input w-32">
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {monthName(i + 1)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="year">
              Tahun
            </label>
            <input id="year" name="year" type="number" defaultValue={year} className="input w-24" />
          </div>
          <div>
            <label className="label" htmlFor="source">
              Sumber
            </label>
            <select id="source" name="source" defaultValue={sp.source ?? ""} className="input w-36">
              <option value="">Semua</option>
              <option value="CASH_BOOK">Buku Kas</option>
              <option value="IMPORT">Import</option>
              <option value="REVERSAL">Jurnal Balik</option>
              <option value="MANUAL">Manual</option>
            </select>
          </div>
          <button className="btn-secondary">Terapkan</button>
        </form>
      </Card>

      {error ? (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error.message}
        </div>
      ) : null}

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Tanggal</th>
                <th className="th">No. Jurnal</th>
                <th className="th">Keterangan</th>
                <th className="th">Kode Event</th>
                {profile.role === "SYSADMIN" ? <th className="th">Daerah</th> : null}
                <th className="th">Sumber</th>
                <th className="th num">Debit</th>
                <th className="th num">Kredit</th>
                <th className="th">Status</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((j: Record<string, unknown>) => {
                const lines = (j.journal_lines as { debit: number; credit: number }[] | null) ?? [];
                const debit = lines.reduce((s, l) => s + Number(l.debit), 0);
                const credit = lines.reduce((s, l) => s + Number(l.credit), 0);
                const balanced = Math.abs(debit - credit) < 0.005;
                return (
                  <tr key={String(j.id)} className="border-b border-slate-50 last:border-0 hover:bg-slate-50">
                    <td className="td">{formatDate(String(j.journal_date))}</td>
                    <td className="td">
                      <Link href={`/journals/${j.id}`} className="link font-mono text-xs font-medium">
                        {String(j.journal_no)}
                      </Link>
                    </td>
                    <td className="td max-w-[360px] truncate">{String(j.description ?? "-")}</td>
                    <td className="td font-mono text-xs">{String(j.event_code ?? "-")}</td>
                    {profile.role === "SYSADMIN" ? (
                      <td className="td text-xs">
                        {(j.regions as { region_code?: string } | null)?.region_code ?? "-"}
                      </td>
                    ) : null}
                    <td className="td text-xs text-slate-500">{String(j.source)}</td>
                    <td className="td num">{money(debit)}</td>
                    <td className="td num">{money(credit)}</td>
                    <td className="td">
                      {balanced ? <Badge tone="green">Seimbang</Badge> : <Badge tone="red">Selisih</Badge>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!data?.length ? <EmptyState>Tidak ada jurnal pada periode ini.</EmptyState> : null}
        </div>
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        Periode {monthName(month)} {year} · menampilkan maksimal 300 jurnal terbaru.
      </p>
    </div>
  );
}
