import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import { createTaxDocument } from "@/lib/actions/tax";
import { currentPeriod, formatDate, money } from "@/lib/format";
import { PPH_JENIS } from "@/lib/types";
import { Badge, Card, EmptyState, Flash, Notice, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

const DOC_TYPES = [
  ["FAKTUR_KELUARAN", "Faktur Pajak Keluaran"],
  ["FAKTUR_MASUKAN", "Faktur Pajak Masukan"],
  ["BUKTI_POTONG_DITERIMA", "Bukti Potong Diterima"],
  ["BUKTI_POTONG_DITERBITKAN", "Bukti Potong Diterbitkan"],
] as const;

export default async function TaxDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string; year?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const { year } = currentPeriod();
  const filterYear = Number(sp.year) || year;

  let query = supabase
    .from("tax_documents")
    .select("*")
    .eq("masa_year", filterYear)
    .order("doc_date", { ascending: false })
    .limit(200);
  if (region.regionId) query = query.eq("region_id", region.regionId);
  const { data: documents } = await query;

  return (
    <div>
      <PageHeader
        title="Dokumen Pajak"
        description="Faktur pajak dan bukti potong disimpan sebagai data; penerbitan tetap di Coretax (PJK-01, PJK-04)."
      />

      <Flash error={sp.error} ok={sp.ok} />

      {region.consolidated ? (
        <Notice tone="amber" title="Mode konsolidasi">
          Pilih satu daerah di kanan atas untuk menambah dokumen pajak. Dokumen bersifat per daerah (ISO-05).
        </Notice>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <SectionTitle hint="PJK-04 / PJK-05">Tambah dokumen</SectionTitle>
          <form action={createTaxDocument} className="space-y-2">
            <input type="hidden" name="region_id" value={region.regionId ?? ""} />
            <div>
              <label className="label" htmlFor="doc_type">
                Jenis dokumen
              </label>
              <select id="doc_type" name="doc_type" className="input" required>
                {DOC_TYPES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="doc_number">
                  Nomor (dari Coretax)
                </label>
                <input id="doc_number" name="doc_number" required className="input" />
              </div>
              <div>
                <label className="label" htmlFor="doc_date">
                  Tanggal
                </label>
                <input id="doc_date" name="doc_date" type="date" required className="input" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="counterpart_name">
                Nama lawan transaksi
              </label>
              <input id="counterpart_name" name="counterpart_name" required className="input" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="counterpart_tax_id">
                  NPWP/NIK (16 digit)
                </label>
                <input
                  id="counterpart_tax_id"
                  name="counterpart_tax_id"
                  inputMode="numeric"
                  maxLength={16}
                  pattern="\d{16}"
                  className="input"
                  placeholder="0000000000000000"
                />
              </div>
              <div>
                <label className="label" htmlFor="transaction_code">
                  Kode transaksi
                </label>
                <select id="transaction_code" name="transaction_code" className="input">
                  <option value="">—</option>
                  {["01", "02", "03", "04", "07", "08"].map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="dpp">
                  DPP
                </label>
                <input id="dpp" name="dpp" inputMode="decimal" className="input text-right tabular-nums" />
              </div>
              <div>
                <label className="label" htmlFor="ppn_amount">
                  PPN
                </label>
                <input id="ppn_amount" name="ppn_amount" inputMode="decimal" className="input text-right tabular-nums" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="pph_jenis">
                  Jenis PPh
                </label>
                <select id="pph_jenis" name="pph_jenis" className="input">
                  {PPH_JENIS.map((jenis) => (
                    <option key={jenis} value={jenis}>
                      {jenis}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="pph_amount">
                  Nilai PPh
                </label>
                <input id="pph_amount" name="pph_amount" inputMode="decimal" className="input text-right tabular-nums" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="notes">
                Catatan
              </label>
              <input id="notes" name="notes" className="input" />
            </div>
            <button className="btn-primary w-full" disabled={region.consolidated}>
              Simpan dokumen
            </button>
          </form>
        </Card>

        <Card className="lg:col-span-3" bodyClassName="p-0">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Dokumen {filterYear}</h2>
            <span className="text-xs text-slate-400">{documents?.length ?? 0} dokumen</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Tanggal</th>
                  <th className="th">Jenis</th>
                  <th className="th">Nomor</th>
                  <th className="th">Lawan</th>
                  <th className="th num">DPP</th>
                  <th className="th num">PPN</th>
                  <th className="th num">PPh</th>
                </tr>
              </thead>
              <tbody>
                {(documents ?? []).map((doc: Record<string, unknown>) => (
                  <tr key={String(doc.id)} className="border-b border-slate-50 last:border-0">
                    <td className="td">{formatDate(String(doc.doc_date))}</td>
                    <td className="td text-xs">
                      <Badge tone={String(doc.doc_type).includes("KELUARAN") ? "teal" : "blue"}>
                        {String(doc.doc_type).replaceAll("_", " ")}
                      </Badge>
                    </td>
                    <td className="td font-mono text-xs">{String(doc.doc_number)}</td>
                    <td className="td max-w-[160px] truncate">{String(doc.counterpart_name)}</td>
                    <td className="td num">{money(Number(doc.dpp))}</td>
                    <td className="td num">{doc.ppn_amount ? money(Number(doc.ppn_amount)) : "-"}</td>
                    <td className="td num">{doc.pph_amount ? money(Number(doc.pph_amount)) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!documents?.length ? <EmptyState>Belum ada dokumen pajak untuk tahun ini.</EmptyState> : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
