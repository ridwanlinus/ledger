import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import { createEventCode, voidEventCode } from "@/lib/actions/event";
import { formatDate } from "@/lib/format";
import { Badge, Card, EmptyState, Flash, Notice, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function EventCodesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string; principal?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);

  let query = supabase
    .from("event_codes")
    .select("*, regions(region_code)")
    .order("code", { ascending: false })
    .limit(300);
  if (region.regionId) query = query.eq("region_id", region.regionId);
  if (sp.principal) query = query.eq("principal_code", sp.principal);
  const { data: rows } = await query;

  const { data: principals } = await supabase
    .from("principals")
    .select("code,name,receivable_coa_code,is_active")
    .eq("is_active", true)
    .order("code");

  const canCreate = profile.role === "PIC" || Boolean(region.regionId);

  return (
    <div>
      <PageHeader
        title="Kode Event"
        description="Format: PT (2) — Lokasi (3) — No urut (4). Nomor urut dibuat otomatis (EVT-03)."
      />

      <Flash error={sp.error} ok={sp.ok} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <SectionTitle hint="EVT-01/02/03">Buat kode event</SectionTitle>
            {!canCreate ? (
              <Notice tone="amber">Pilih satu daerah di kanan atas untuk membuat kode event.</Notice>
            ) : (
              <form action={createEventCode} className="space-y-2">
                {profile.role === "SYSADMIN" ? (
                  <input type="hidden" name="region_id" value={region.regionId ?? ""} />
                ) : null}
                <div>
                  <label className="label" htmlFor="principal_code">
                    Principal (kode PT)
                  </label>
                  <select id="principal_code" name="principal_code" required className="input">
                    <option value="">— pilih —</option>
                    {(principals ?? []).map((p: { code: string; name: string; receivable_coa_code: string }) => (
                      <option key={p.code} value={p.code}>
                        {p.code} · {p.name} ({p.receivable_coa_code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="sales_type">
                    Jenis penjualan
                  </label>
                  <select id="sales_type" name="sales_type" className="input">
                    <option value="">—</option>
                    <option value="MF">MF</option>
                    <option value="PB">PB (Penggantian Biaya)</option>
                    <option value="MG">MG (Margin Barang)</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="program">
                    Program
                  </label>
                  <input id="program" name="program" className="input" placeholder="mis. STS" />
                </div>
                <div>
                  <label className="label" htmlFor="description">
                    Keterangan
                  </label>
                  <input id="description" name="description" className="input" />
                </div>
                <button className="btn-primary w-full">Generate kode</button>
                <p className="text-[11px] text-slate-400">
                  Segmen lokasi otomatis mengikuti kode daerah Anda (EVT-02). Nomor tidak dapat diisi manual.
                </p>
              </form>
            )}
          </Card>

          <Card>
            <SectionTitle>Principal</SectionTitle>
            <ul className="space-y-1 text-sm">
              {(principals ?? []).map((p: { code: string; name: string; receivable_coa_code: string }) => (
                <li key={p.code} className="flex items-center justify-between gap-2">
                  <span>
                    <span className="font-mono text-xs text-slate-500">{p.code}</span> {p.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">{p.receivable_coa_code}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-slate-400">Satu kode PT = satu akun piutang (EVT-06).</p>
          </Card>
        </div>

        <Card className="lg:col-span-2" bodyClassName="p-0">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Daftar kode event</h2>
            <form className="flex items-center gap-1">
              <select name="principal" defaultValue={sp.principal ?? ""} className="input w-32 py-1 text-xs">
                <option value="">Semua PT</option>
                {(principals ?? []).map((p: { code: string; name: string }) => (
                  <option key={p.code} value={p.code}>
                    {p.code}
                  </option>
                ))}
              </select>
              <button className="btn-secondary px-2 py-1 text-xs">Filter</button>
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Kode</th>
                  <th className="th">Principal</th>
                  {profile.role === "SYSADMIN" ? <th className="th">Daerah</th> : null}
                  <th className="th">Program</th>
                  <th className="th">Dibuat</th>
                  <th className="th">Status</th>
                  <th className="th" />
                </tr>
              </thead>
              <tbody>
                {(rows ?? []).map((row: Record<string, unknown>) => (
                  <tr key={String(row.id)} className="border-b border-slate-50 last:border-0">
                    <td className="td font-mono text-xs font-medium">{String(row.code)}</td>
                    <td className="td text-xs">{String(row.principal_code)}</td>
                    {profile.role === "SYSADMIN" ? (
                      <td className="td text-xs">
                        {(row.regions as { region_code?: string } | null)?.region_code ?? "-"}
                      </td>
                    ) : null}
                    <td className="td text-xs">
                      {String(row.program ?? "-")}
                      {row.sales_type ? <span className="ml-1 text-[10px] text-slate-400">{String(row.sales_type)}</span> : null}
                    </td>
                    <td className="td text-xs text-slate-500">{formatDate(String(row.created_at))}</td>
                    <td className="td">
                      {row.status === "VOID" ? <Badge tone="red">VOID</Badge> : <Badge tone="green">Aktif</Badge>}
                      {row.void_reason ? (
                        <div className="max-w-[160px] truncate text-[10px] text-slate-400">{String(row.void_reason)}</div>
                      ) : null}
                    </td>
                    <td className="td">
                      {row.status !== "VOID" ? (
                        <details>
                          <summary className="cursor-pointer text-xs text-rose-600">Void</summary>
                          <form action={voidEventCode} className="mt-1 w-52 space-y-1 rounded border border-slate-200 bg-white p-2 shadow">
                            <input type="hidden" name="id" value={String(row.id)} />
                            <input name="reason" required minLength={5} placeholder="Alasan void" className="input py-1 text-xs" />
                            <button className="btn-danger w-full py-1 text-[11px]">Void kode</button>
                          </form>
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows?.length ? <EmptyState>Belum ada kode event.</EmptyState> : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
