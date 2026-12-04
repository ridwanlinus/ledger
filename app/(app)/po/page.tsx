import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import { advancePo, createPo, updatePoPayment } from "@/lib/actions/po";
import { formatDate, money } from "@/lib/format";
import { Badge, Card, EmptyState, Flash, Notice, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

const FLOW = ["PO", "PELAKSANAAN", "SELESAI", "DIINVOICEKAN", "LUNAS"];

export default async function PoPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);

  let query = supabase
    .from("po_progress")
    .select("*, regions(region_code,name)")
    .order("tgl_po", { ascending: false })
    .limit(200);
  if (region.regionId) query = query.eq("region_id", region.regionId);
  const { data: rows } = await query;

  const { data: events } = await supabase
    .from("event_codes")
    .select("code")
    .eq("region_id", region.regionId ?? "00000000-0000-0000-0000-000000000000")
    .neq("status", "VOID")
    .order("code", { ascending: false })
    .limit(200);

  return (
    <div>
      <PageHeader
        title="PO Progress"
        description="Menggantikan papan tulis; dasar rencana arus kas (POP-01)."
      />

      <Flash error={sp.error} ok={sp.ok} />

      {region.consolidated ? (
        <Notice tone="amber" title="Mode konsolidasi">
          PO Progress diinput per daerah. Pilih daerah di kanan atas untuk menambah PO.
        </Notice>
      ) : (
        <Card className="mb-4">
          <SectionTitle hint="POP-01">Catat PO baru</SectionTitle>
          <form action={createPo} className="grid gap-3 md:grid-cols-6">
            <input type="hidden" name="region_id" value={region.regionId ?? ""} />
            <div>
              <label className="label" htmlFor="no_po">
                No. PO
              </label>
              <input id="no_po" name="no_po" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="tgl_po">
                Tanggal PO
              </label>
              <input id="tgl_po" name="tgl_po" type="date" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="event_code">
                Kode Event
              </label>
              <select id="event_code" name="event_code" className="input">
                <option value="">—</option>
                {(events ?? []).map((ev: { code: string }) => (
                  <option key={ev.code} value={ev.code}>
                    {ev.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="nilai_po">
                Nilai PO
              </label>
              <input id="nilai_po" name="nilai_po" inputMode="decimal" className="input text-right tabular-nums" />
            </div>
            <div className="md:col-span-2">
              <label className="label" htmlFor="catatan">
                Catatan
              </label>
              <input id="catatan" name="catatan" className="input" />
            </div>
            <div className="md:col-span-6">
              <button className="btn-primary">Simpan PO</button>
            </div>
          </form>
        </Card>
      )}

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">No. PO</th>
                <th className="th">Tgl PO</th>
                <th className="th">Kode Event</th>
                {profile.role === "SYSADMIN" ? <th className="th">Daerah</th> : null}
                <th className="th">Pelaksanaan</th>
                <th className="th">Invoice</th>
                <th className="th num">Nilai PO</th>
                <th className="th">Pembayaran</th>
                <th className="th">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((po: Record<string, unknown>) => {
                const idx = FLOW.indexOf(String(po.status_pelaksanaan));
                const next = FLOW[idx + 1];
                return (
                  <tr key={String(po.id)} className="border-b border-slate-50 last:border-0 align-top">
                    <td className="td font-medium">{String(po.no_po)}</td>
                    <td className="td">{formatDate(String(po.tgl_po))}</td>
                    <td className="td font-mono text-xs">{String(po.event_code ?? "-")}</td>
                    {profile.role === "SYSADMIN" ? (
                      <td className="td text-xs">
                        {(po.regions as { region_code?: string } | null)?.region_code ?? "-"}
                      </td>
                    ) : null}
                    <td className="td">
                      <Badge
                        tone={
                          po.status_pelaksanaan === "LUNAS"
                            ? "green"
                            : po.status_pelaksanaan === "PO"
                              ? "slate"
                              : "teal"
                        }
                      >
                        {String(po.status_pelaksanaan)}
                      </Badge>
                      {po.tgl_selesai ? (
                        <div className="text-[11px] text-slate-400">selesai {formatDate(String(po.tgl_selesai))}</div>
                      ) : null}
                    </td>
                    <td className="td text-xs">
                      {po.no_invoice ? String(po.no_invoice) : "-"}
                      {po.tgl_invoice ? (
                        <div className="text-[11px] text-slate-400">{formatDate(String(po.tgl_invoice))}</div>
                      ) : null}
                    </td>
                    <td className="td num">{po.nilai_po ? money(Number(po.nilai_po)) : "-"}</td>
                    <td className="td">
                      <form action={updatePoPayment} className="flex items-center gap-1">
                        <input type="hidden" name="po_id" value={String(po.id)} />
                        <select name="status_pembayaran" defaultValue={String(po.status_pembayaran)} className="input w-28 py-1 text-xs">
                          <option value="BELUM">BELUM</option>
                          <option value="SEBAGIAN">SEBAGIAN</option>
                          <option value="LUNAS">LUNAS</option>
                        </select>
                        <button className="btn-secondary px-2 py-1 text-[11px]">Set</button>
                      </form>
                      {po.tgl_lunas ? (
                        <div className="text-[11px] text-slate-400">lunas {formatDate(String(po.tgl_lunas))}</div>
                      ) : null}
                    </td>
                    <td className="td">
                      {next ? (
                        <form action={advancePo} className="space-y-1">
                          <input type="hidden" name="po_id" value={String(po.id)} />
                          {next === "DIINVOICEKAN" ? (
                            <input name="no_invoice" placeholder="No. invoice" required className="input w-32 py-1 text-xs" />
                          ) : null}
                          {next === "SELESAI" ? (
                            <input name="tgl_selesai" type="date" className="input w-32 py-1 text-xs" />
                          ) : null}
                          <button className="btn-secondary px-2 py-1 text-[11px]">→ {next}</button>
                        </form>
                      ) : (
                        <span className="text-xs text-slate-400">selesai</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows?.length ? <EmptyState>Belum ada PO.</EmptyState> : null}
        </div>
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        Alur status tidak boleh loncat: PO → Pelaksanaan → Selesai → Diinvoicekan → Lunas (POP-02).
      </p>
    </div>
  );
}
