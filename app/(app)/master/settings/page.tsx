import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import {
  createPrincipal,
  createTaxParameter,
  updateCoaAttributes,
} from "@/lib/actions/master";
import { createCashBook, createRegion, updateCashBookOpening } from "@/lib/actions/cash";
import { formatDate, money } from "@/lib/format";
import { Badge, Card, EmptyState, Flash, Notice, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const isAdmin = profile.role === "SYSADMIN";

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Pengaturan" description="Master dan parameter sistem." />
        <Notice tone="slate">
          Halaman ini hanya untuk Sysadmin. PIC dapat membaca COA dan Kode Event pada menu masing-masing.
        </Notice>
      </div>
    );
  }

  const [{ data: regions }, { data: principals }, { data: params }, { data: books }, { data: coa }] =
    await Promise.all([
      supabase.from("regions").select("*").order("region_code", { nullsFirst: false }),
      supabase.from("principals").select("*").order("code"),
      supabase.from("tax_parameters").select("*").order("key").order("berlaku_mulai", { ascending: false }),
      supabase.from("cash_books").select("*, regions(region_code,name)").order("name"),
      supabase.from("coa").select("code,name").eq("is_posting", true).eq("is_active", true).order("code"),
    ]);

  const bankAccounts = (coa ?? []).filter((c: { code: string }) => c.code.startsWith("1-11"));

  return (
    <div>
      <PageHeader title="Pengaturan" description="Identitas pajak daerah, principal, parameter pajak, dan buku kas." />

      <Flash error={sp.error} ok={sp.ok} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <SectionTitle hint="PJK-08 / TBD-9">Identitas pajak daerah</SectionTitle>
          <form action={createRegion} className="grid gap-2 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="region_id">
                Daerah
              </label>
              <select id="region_id" name="region_id" className="input" required>
                {(regions ?? []).map((r: { id: string; region_code: string | null; name: string }) => (
                  <option key={r.id} value={r.id}>
                    {r.region_code ?? "(tanpa kode)"} — {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="region_code">
                Kode (3 huruf)
              </label>
              <input
                id="region_code"
                name="region_code"
                maxLength={3}
                placeholder="TBD-1"
                className="input font-mono uppercase"
              />
            </div>
            <div>
              <label className="label" htmlFor="name">
                Nama
              </label>
              <input id="name" name="name" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="tax_id">
                NPWP 16 digit
              </label>
              <input id="tax_id" name="tax_id" inputMode="numeric" maxLength={16} pattern="\d{16}" className="input font-mono" />
            </div>
            <div>
              <label className="label" htmlFor="nitku">
                NITKU
              </label>
              <input id="nitku" name="nitku" className="input font-mono" />
            </div>
            <div className="sm:col-span-6">
              <button className="btn-primary">Simpan identitas</button>
            </div>
          </form>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Kode</th>
                  <th className="th">Nama</th>
                  <th className="th">NPWP</th>
                  <th className="th">NITKU</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody>
                {(regions ?? []).map((r: Record<string, unknown>) => (
                  <tr key={String(r.id)} className="border-b border-slate-50 last:border-0">
                    <td className="td font-mono text-xs">{String(r.region_code ?? "—")}</td>
                    <td className="td text-xs">{String(r.name)}</td>
                    <td className="td font-mono text-[11px]">{r.tax_id ? String(r.tax_id) : "belum diisi"}</td>
                    <td className="td font-mono text-[11px]">{r.nitku ? String(r.nitku) : "-"}</td>
                    <td className="td">
                      {r.is_placeholder ? (
                        <Badge tone="slate">placeholder</Badge>
                      ) : r.is_active ? (
                        <Badge tone="green">aktif</Badge>
                      ) : (
                        <Badge tone="amber">nonaktif</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            TBD-1: 13 daerah masih placeholder tanpa kode. TBD-9: NPWP/NITKU menunggu data klien.
          </p>
        </Card>

        <Card>
          <SectionTitle hint="PJK-09">Parameter pajak berversi</SectionTitle>
          <form action={createTaxParameter} className="grid gap-2 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="key">
                Key
              </label>
              <input id="key" name="key" required className="input font-mono text-xs" placeholder="PPN_TARIF" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="label">
                Label
              </label>
              <input id="label" name="label" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="value_numeric">
                Nilai
              </label>
              <input id="value_numeric" name="value_numeric" inputMode="decimal" className="input text-right" />
            </div>
            <div>
              <label className="label" htmlFor="berlaku_mulai">
                Berlaku
              </label>
              <input id="berlaku_mulai" name="berlaku_mulai" type="date" required className="input" />
            </div>
            <div className="sm:col-span-6">
              <button className="btn-primary">Tambah parameter</button>
            </div>
          </form>

          <div className="mt-4 max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Key</th>
                  <th className="th num">Nilai</th>
                  <th className="th">Berlaku mulai</th>
                  <th className="th">Sampai</th>
                </tr>
              </thead>
              <tbody>
                {(params ?? []).map((p: Record<string, unknown>) => (
                  <tr key={String(p.id)} className="border-b border-slate-50 last:border-0">
                    <td className="td font-mono text-[11px]">{String(p.key)}</td>
                    <td className="td num text-xs">
                      {p.value_numeric !== null && p.value_numeric !== undefined
                        ? Number(p.value_numeric)
                        : p.value_text
                          ? String(p.value_text)
                          : "—"}
                    </td>
                    <td className="td text-xs">{formatDate(String(p.berlaku_mulai))}</td>
                    <td className="td text-xs">{p.berlaku_sampai ? formatDate(String(p.berlaku_sampai)) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <SectionTitle hint="EVT-06">Principal</SectionTitle>
          <form action={createPrincipal} className="grid gap-2 sm:grid-cols-4">
            <div>
              <label className="label" htmlFor="code">
                Kode
              </label>
              <input id="code" name="code" required maxLength={2} className="input font-mono uppercase" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="principal_name">
                Nama
              </label>
              <input id="principal_name" name="name" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="receivable_coa_code">
                Akun piutang
              </label>
              <select id="receivable_coa_code" name="receivable_coa_code" className="input">
                {(coa ?? [])
                  .filter((c: { code: string }) => c.code.startsWith("1-12"))
                  .map((c: { code: string; name: string }) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-4">
              <button className="btn-primary">Tambah principal</button>
            </div>
          </form>
          <ul className="mt-3 space-y-1 text-sm">
            {(principals ?? []).map((p: Record<string, unknown>) => (
              <li key={String(p.id)} className="flex justify-between">
                <span>
                  <span className="font-mono text-xs text-slate-500">{String(p.code)}</span> {String(p.name)}
                </span>
                <span className="font-mono text-[11px] text-slate-400">{String(p.receivable_coa_code)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <SectionTitle hint="KAS-01 / KAS-05">Buku kas & saldo awal</SectionTitle>
          <form action={createCashBook} className="grid gap-2 sm:grid-cols-4">
            <div>
              <label className="label" htmlFor="book_region">
                Daerah
              </label>
              <select id="book_region" name="region_id" className="input" required>
                {(regions ?? [])
                  .filter((r: { region_code: string | null }) => r.region_code)
                  .map((r: { id: string; region_code: string }) => (
                    <option key={r.id} value={r.id}>
                      {r.region_code}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="book_coa">
                Akun kas/bank
              </label>
              <select id="book_coa" name="coa_code" className="input" required>
                {bankAccounts.map((c: { code: string; name: string }) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="book_name">
                Nama buku
              </label>
              <input id="book_name" name="name" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="opening_date">
                Tanggal saldo awal
              </label>
              <input id="opening_date" name="opening_date" type="date" className="input" />
            </div>
            <div className="sm:col-span-4">
              <button className="btn-primary">Buat buku kas</button>
            </div>
          </form>

          <div className="mt-4 max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Daerah</th>
                  <th className="th">Buku</th>
                  <th className="th">Akun</th>
                  <th className="th">Saldo awal</th>
                  <th className="th" />
                </tr>
              </thead>
              <tbody>
                {(books ?? []).map((b: Record<string, unknown>) => (
                  <tr key={String(b.id)} className="border-b border-slate-50 last:border-0">
                    <td className="td text-xs">
                      {(b.regions as { region_code?: string } | null)?.region_code ?? "-"}
                    </td>
                    <td className="td text-xs">{String(b.name)}</td>
                    <td className="td font-mono text-[11px]">{String(b.coa_code)}</td>
                    <td className="td text-xs">{money(Number(b.opening_balance))}</td>
                    <td className="td">
                      <details>
                        <summary className="cursor-pointer text-xs text-slate-500">Ubah</summary>
                        <form action={updateCashBookOpening} className="mt-1 flex items-center gap-1">
                          <input type="hidden" name="book_id" value={String(b.id)} />
                          <input
                            name="opening_balance"
                            defaultValue={money(Number(b.opening_balance))}
                            className="input w-28 py-1 text-xs text-right"
                          />
                          <input
                            name="opening_date"
                            type="date"
                            defaultValue={String(b.opening_date)}
                            className="input w-32 py-1 text-xs"
                          />
                          <button className="btn-secondary px-2 py-1 text-[11px]">Set</button>
                        </form>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!books?.length ? <EmptyState>Belum ada buku kas.</EmptyState> : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
