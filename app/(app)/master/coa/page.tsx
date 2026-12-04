import { requireAuth } from "@/lib/auth";
import { createCoaAccount, toggleCoaActive, updateCoaAttributes } from "@/lib/actions/master";
import { money } from "@/lib/format";
import { TAX_TYPES, type CoaRow } from "@/lib/types";
import { Badge, Card, EmptyState, Flash, Notice, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function CoaPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string; q?: string; inactive?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const isAdmin = profile.role === "SYSADMIN";

  let query = supabase
    .from("coa")
    .select("*, coa_classification(report,group_code,subgroup_code)")
    .order("code");
  if (sp.q) query = query.or(`name.ilike.%${sp.q}%,code.ilike.%${sp.q}%`);
  const { data } = await query;
  const rows = (data ?? []) as CoaRow[];
  const visible = sp.inactive === "1" ? rows : rows.filter((r) => r.is_active);

  const { data: classifications } = await supabase
    .from("coa_classification")
    .select("id,report,group_code,subgroup_code,label")
    .order("report")
    .order("sort_order");

  return (
    <div>
      <PageHeader
        title="Chart of Account"
        description="COA global dan baku untuk 21 daerah. PIC hanya-baca (COA-01)."
      >
        <a href="/api/export?type=coa" className="btn-secondary">
          Unduh Excel
        </a>
      </PageHeader>

      <Flash error={sp.error} ok={sp.ok} />

      {!isAdmin ? (
        <Notice tone="slate">
          Anda hanya dapat membaca COA. Perubahan akun dilakukan Sysadmin dan tercatat pada audit log.
        </Notice>
      ) : null}

      <Card className="mt-4 mb-4" bodyClassName="p-3">
        <form className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="q">
              Cari kode / nama
            </label>
            <input id="q" name="q" defaultValue={sp.q ?? ""} className="input w-64" />
          </div>
          <label className="flex items-center gap-1.5 pb-2 text-xs text-slate-600">
            <input type="checkbox" name="inactive" value="1" defaultChecked={sp.inactive === "1"} />
            Tampilkan akun nonaktif
          </label>
          <button className="btn-secondary">Terapkan</button>
        </form>
      </Card>

      {isAdmin ? (
        <Card className="mb-4">
          <SectionTitle hint="COA-02 · format D-DDD">Tambah akun</SectionTitle>
          <form action={createCoaAccount} className="grid gap-3 md:grid-cols-8">
            <div>
              <label className="label" htmlFor="code">
                Kode
              </label>
              <input id="code" name="code" required placeholder="6-560" className="input font-mono" />
            </div>
            <div className="md:col-span-2">
              <label className="label" htmlFor="name">
                Nama akun
              </label>
              <input id="name" name="name" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="parent_code">
                Induk
              </label>
              <select id="parent_code" name="parent_code" className="input">
                <option value="">—</option>
                {rows
                  .filter((r) => !r.is_posting)
                  .map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code} {r.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="level">
                Level
              </label>
              <select id="level" name="level" className="input" defaultValue="POSTING">
                <option value="POSTING">Posting</option>
                <option value="H3">H3 (header)</option>
                <option value="H2">H2 (header)</option>
                <option value="H1">H1 (header)</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="report">
                Laporan
              </label>
              <select id="report" name="report" className="input" defaultValue="RL">
                <option value="NR">Neraca</option>
                <option value="RL">Rugi Laba</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="normal_balance">
                Saldo normal
              </label>
              <select id="normal_balance" name="normal_balance" className="input" defaultValue="D">
                <option value="D">Debit</option>
                <option value="K">Kredit</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="tax_type">
                Tipe pajak
              </label>
              <select id="tax_type" name="tax_type" className="input">
                <option value="">—</option>
                {TAX_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-8">
              <button className="btn-primary">Tambah akun</button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Kode</th>
                <th className="th min-w-[240px]">Nama</th>
                <th className="th">Level</th>
                <th className="th">Laporan</th>
                <th className="th">Saldo</th>
                <th className="th">Klasifikasi</th>
                <th className="th">Pajak / Fiskal</th>
                <th className="th">Status</th>
                {isAdmin ? <th className="th">Aksi</th> : null}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.code} className={`border-b border-slate-50 last:border-0 ${row.is_posting ? "" : "bg-slate-50/50"}`}>
                  <td className="td font-mono text-xs">{row.code}</td>
                  <td className={`td ${row.is_posting ? "pl-8" : "font-medium"}`}>
                    {row.name}
                    {row.is_contra ? <span className="ml-1 text-[10px] text-amber-600">(kontra)</span> : null}
                  </td>
                  <td className="td text-xs">{row.level}</td>
                  <td className="td text-xs">{row.report}</td>
                  <td className="td text-xs">{row.normal_balance}</td>
                  <td className="td text-[11px] text-slate-500">
                    {row.coa_classification
                      ? `${row.coa_classification.group_code}${row.coa_classification.subgroup_code ? `/${row.coa_classification.subgroup_code}` : ""}`
                      : "-"}
                  </td>
                  <td className="td text-[11px]">
                    {row.tax_type ? <Badge tone="blue">{row.tax_type}</Badge> : null}
                    <div className="mt-0.5 text-slate-400">{row.fiscal_treatment}</div>
                  </td>
                  <td className="td">
                    {row.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="slate">Nonaktif</Badge>}
                  </td>
                  {isAdmin ? (
                    <td className="td">
                      <div className="flex flex-col gap-1">
                        <form action={toggleCoaActive}>
                          <input type="hidden" name="code" value={row.code} />
                          <input type="hidden" name="active" value={row.is_active ? "0" : "1"} />
                          <button className="link text-xs">{row.is_active ? "Nonaktifkan" : "Aktifkan"}</button>
                        </form>
                        <details>
                          <summary className="cursor-pointer text-xs text-slate-500">Atribut</summary>
                          <form action={updateCoaAttributes} className="mt-1 w-64 space-y-1 rounded border border-slate-200 bg-white p-2 shadow">
                            <input type="hidden" name="code" value={row.code} />
                            <input name="name" defaultValue={row.name} className="input py-1 text-xs" />
                            <select name="fiscal_treatment" defaultValue={row.fiscal_treatment} className="input py-1 text-xs">
                              <option value="PERLU_TELAAH">PERLU_TELAAH</option>
                              <option value="DEDUCTIBLE">DEDUCTIBLE</option>
                              <option value="NON_DEDUCTIBLE">NON_DEDUCTIBLE</option>
                              <option value="FINAL">FINAL</option>
                              <option value="NON_OBJEK">NON_OBJEK</option>
                            </select>
                            <select name="classification_id" defaultValue={row.classification_id ?? ""} className="input py-1 text-xs">
                              <option value="">— klasifikasi —</option>
                              {(classifications ?? []).map((c: Record<string, unknown>) => (
                                <option key={String(c.id)} value={String(c.id)}>
                                  {String(c.report)} {String(c.group_code)}
                                  {c.subgroup_code ? `/${String(c.subgroup_code)}` : ""}
                                </option>
                              ))}
                            </select>
                            <button className="btn-secondary w-full py-1 text-[11px]">Simpan</button>
                          </form>
                        </details>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length ? <EmptyState>Tidak ada akun.</EmptyState> : null}
        </div>
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        {visible.length} akun ditampilkan · kode immutable setelah dipakai (COA-02) · pemetaan klasifikasi NL masih
        TBD-5.
      </p>
    </div>
  );
}
