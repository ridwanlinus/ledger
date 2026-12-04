import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext, regionLabel } from "@/lib/region";
import { loadPph, loadPpn, loadTrialBalance } from "@/lib/report-data";
import { postingRows, summarize, tbNumber } from "@/lib/reports";
import { currentPeriod, money, monthName } from "@/lib/format";
import { Badge, Card, EmptyState, Notice, PageHeader } from "@/components/ui";
import { PeriodFilter } from "@/components/period-filter";

export const dynamic = "force-dynamic";

type Tab = "ppn" | "pph" | "fiskal";

export default async function TaxPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const now = currentPeriod();
  const year = Number(sp.year) || now.year;
  const month = Number(sp.month) || now.month;
  const tab: Tab = sp.tab === "pph" ? "pph" : sp.tab === "fiskal" ? "fiskal" : "ppn";

  const [ppn, pph, tb] = await Promise.all([
    loadPpn(supabase, region.regionId, year),
    loadPph(supabase, region.regionId, year),
    loadTrialBalance(supabase, region.regionId, year, month),
  ]);

  const summary = summarize(tb);
  const rl = postingRows(tb).filter((r) => /^[4568-9]/.test(r.coa_code));

  const corrections = rl
    .map((row) => {
      const amount = row.normal_balance === "K" ? -tbNumber(row, "ending") : tbNumber(row, "ending");
      const isExpense = /^[569]/.test(row.coa_code);
      const isIncome = /^[48]/.test(row.coa_code);
      let adjustment = 0;
      if (isExpense && (row.fiscal_treatment === "NON_DEDUCTIBLE" || row.fiscal_treatment === "FINAL")) {
        adjustment = Math.abs(amount);
      }
      if (isIncome && row.fiscal_treatment === "NON_OBJEK") {
        adjustment = -Math.abs(amount);
      }
      return { row, amount, adjustment };
    })
    .filter((c) => c.row.fiscal_treatment !== "DEDUCTIBLE" || c.adjustment !== 0);

  const totalPositive = corrections.filter((c) => c.adjustment > 0).reduce((s, c) => s + c.adjustment, 0);
  const totalNegative = corrections.filter((c) => c.adjustment < 0).reduce((s, c) => s + c.adjustment, 0);
  const fiscalNet = summary.netProfit + totalPositive + totalNegative;

  const tabs: { key: Tab; label: string }[] = [
    { key: "ppn", label: "PPN" },
    { key: "pph", label: "PPh" },
    { key: "fiskal", label: "Rekonsiliasi Fiskal" },
  ];

  return (
    <div>
      <PageHeader
        title="Rekap Pajak"
        description={`${regionLabel(region.region)} · tahun ${year} · orientasi perpajakan Indonesia (PJK-01)`}
      >
        <Link href={`/api/export?type=ppn&year=${year}`} className="btn-secondary">
          Unduh PPN
        </Link>
        <Link href={`/api/export?type=pph&year=${year}`} className="btn-secondary">
          Unduh PPh
        </Link>
        <Link href="/tax/documents" className="btn-secondary">
          Dokumen pajak
        </Link>
      </PageHeader>

      <Card className="mb-4" bodyClassName="p-3">
        <PeriodFilter
          year={year}
          month={month}
          extra={
            <div className="flex items-end gap-1">
              {tabs.map((t) => (
                <Link
                  key={t.key}
                  href={`/tax?year=${year}&month=${month}&tab=${t.key}`}
                  className={`btn ${tab === t.key ? "bg-teal-700 text-white" : "border border-slate-300 bg-white text-slate-600"}`}
                >
                  {t.label}
                </Link>
              ))}
            </div>
          }
        />
      </Card>

      <Notice tone="slate">
        Sistem mencatat dan menyiapkan data. Penerbitan faktur pajak, bukti potong, dan pelaporan SPT dilakukan di
        Coretax (PJK-01).
      </Notice>

      {tab === "ppn" ? (
        <Card className="mt-4" bodyClassName="p-0">
          <div className="border-b border-slate-100 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Rekap PPN per masa {year}</h2>
            <p className="text-xs text-slate-500">
              PPN keluaran dari akun bertipe PPN_KELUARAN, masukan dari PPN_MASUKAN. Rekonsiliasi omzet vs DPP faktur
              sebagai bahan telaah SP2DK (PJK-10).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Masa</th>
                  <th className="th num">Omzet (4-xxx)</th>
                  <th className="th num">PPN Keluaran</th>
                  <th className="th num">PPN Masukan</th>
                  <th className="th num">PPN Kurang/Lebih</th>
                  <th className="th num">DPP Faktur</th>
                  <th className="th num">Selisih Omzet</th>
                </tr>
              </thead>
              <tbody>
                {ppn.map((row: Record<string, unknown>) => {
                  const selisih = Number(row.omzet) - Number(row.dpp_faktur);
                  return (
                    <tr key={String(row.masa)} className="border-b border-slate-50 last:border-0">
                      <td className="td">{monthName(Number(row.masa))}</td>
                      <td className="td num">{money(Number(row.omzet))}</td>
                      <td className="td num">{money(Number(row.ppn_keluaran))}</td>
                      <td className="td num">{money(Number(row.ppn_masukan))}</td>
                      <td className="td num font-medium">
                        {money(Number(row.ppn_keluaran) - Number(row.ppn_masukan))}
                      </td>
                      <td className="td num">{money(Number(row.dpp_faktur))}</td>
                      <td className={`td num ${Math.abs(selisih) > 0.005 && Number(row.omzet) ? "text-amber-700" : ""}`}>
                        {money(selisih)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 p-3 text-[11px] text-slate-400">
            Selisih omzet ≠ 0 perlu telaah: omzet akun 4-xxx vs DPP faktur pajak keluaran.
          </div>
        </Card>
      ) : null}

      {tab === "pph" ? (
        <Card className="mt-4" bodyClassName="p-0">
          <div className="border-b border-slate-100 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Rekap PPh dipotong / dipungut {year}</h2>
            <p className="text-xs text-slate-500">Berdasarkan data PPh eksplisit pada buku kas (PJK-05).</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Masa</th>
                  <th className="th">Jenis PPh</th>
                  <th className="th">Arah</th>
                  <th className="th num">DPP</th>
                  <th className="th num">PPh</th>
                  <th className="th num">Jumlah transaksi</th>
                </tr>
              </thead>
              <tbody>
                {pph.map((row: Record<string, unknown>, i: number) => (
                  <tr key={i} className="border-b border-slate-50 last:border-0">
                    <td className="td">{monthName(Number(row.masa))}</td>
                    <td className="td">{String(row.pph_jenis)}</td>
                    <td className="td text-xs text-slate-500">{String(row.arah)}</td>
                    <td className="td num">{money(Number(row.dpp))}</td>
                    <td className="td num">{money(Number(row.pph))}</td>
                    <td className="td num">{String(row.jumlah)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!pph.length ? <EmptyState>Belum ada transaksi PPh pada tahun ini.</EmptyState> : null}
          </div>
        </Card>
      ) : null}

      {tab === "fiskal" ? (
        <Card className="mt-4" bodyClassName="p-0">
          <div className="border-b border-slate-100 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Rekonsiliasi Fiskal</h2>
            <p className="text-xs text-slate-500">
              Laba komersial → koreksi berdasarkan <span className="font-mono">fiscal_treatment</span> per akun
              (COA-10) → penghasilan neto fiskal. Nilai awal semua akun PERLU_TELAAH (TBD-13).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Akun</th>
                  <th className="th">Perlakuan</th>
                  <th className="th num">Nilai komersial</th>
                  <th className="th num">Koreksi</th>
                </tr>
              </thead>
              <tbody>
                {corrections.map(({ row, amount, adjustment }) => (
                  <tr key={row.coa_code} className="border-b border-slate-50 last:border-0">
                    <td className="td">
                      <span className="font-mono text-xs">{row.coa_code}</span>
                      <div className="text-[11px] text-slate-500">{row.coa_name}</div>
                    </td>
                    <td className="td">
                      <Badge
                        tone={
                          row.fiscal_treatment === "NON_DEDUCTIBLE" || row.fiscal_treatment === "FINAL"
                            ? "amber"
                            : row.fiscal_treatment === "NON_OBJEK"
                              ? "blue"
                              : "slate"
                        }
                      >
                        {row.fiscal_treatment}
                      </Badge>
                    </td>
                    <td className="td num">{money(amount)}</td>
                    <td className="td num">{adjustment ? money(adjustment) : "-"}</td>
                  </tr>
                ))}
                {!corrections.length ? (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState>Belum ada akun dengan perlakuan fiskal khusus.</EmptyState>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <div className="grid gap-2 border-t border-slate-200 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-[11px] uppercase text-slate-500">Laba komersial</div>
              <div className="font-semibold tabular-nums">{money(summary.netProfit)}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-slate-500">Koreksi positif</div>
              <div className="font-semibold tabular-nums text-amber-700">{money(totalPositive)}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-slate-500">Koreksi negatif</div>
              <div className="font-semibold tabular-nums text-sky-700">{money(totalNegative)}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-slate-500">Penghasilan neto fiskal</div>
              <div className="font-semibold tabular-nums text-teal-800">{money(fiscalNet)}</div>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
