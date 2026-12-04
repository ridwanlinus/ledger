import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import { commitImport, rollbackImport, uploadImport } from "@/lib/actions/import";
import { formatDateTime } from "@/lib/format";
import { IMPORT_COLUMNS } from "@/lib/import-template";
import { Badge, Card, EmptyState, Flash, Notice, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

type ImportRow = {
  id: string;
  row_no: number;
  payload: Record<string, string>;
  errors: { field: string; message: string }[];
  is_valid: boolean;
  cash_entry_id: string | null;
};

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; error?: string; ok?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);

  let booksQuery = supabase
    .from("cash_books")
    .select("id,name,region_id,regions(region_code,name)")
    .eq("is_active", true)
    .order("name");
  if (region.regionId) booksQuery = booksQuery.eq("region_id", region.regionId);
  const { data: books } = await booksQuery;

  let batchesQuery = supabase
    .from("imports")
    .select("*, regions(region_code,name)")
    .order("created_at", { ascending: false })
    .limit(25);
  if (region.regionId) batchesQuery = batchesQuery.eq("region_id", region.regionId);
  const { data: batches } = await batchesQuery;

  let batch: Record<string, unknown> | null = null;
  let rows: ImportRow[] = [];
  if (sp.id) {
    const { data } = await supabase.from("imports").select("*, regions(region_code,name)").eq("id", sp.id).maybeSingle();
    if (data && (profile.role === "SYSADMIN" || data.region_id === profile.region_id)) {
      batch = data;
      const { data: rowData } = await supabase
        .from("import_rows")
        .select("id,row_no,payload,errors,is_valid,cash_entry_id")
        .eq("import_id", sp.id)
        .order("row_no");
      rows = (rowData ?? []) as ImportRow[];
    }
  }

  return (
    <div>
      <PageHeader
        title="Import Data"
        description="Upload → validasi/preview → konfirmasi commit. Tidak ada commit langsung (IMP-01)."
      >
        <a href="/api/import/template" className="btn-secondary">
          Unduh template
        </a>
      </PageHeader>

      <Flash error={sp.error} ok={sp.ok} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <SectionTitle hint="IMP-06 · template v1">Upload file</SectionTitle>
            <form action={uploadImport} className="space-y-2">
              <div>
                <label className="label" htmlFor="cash_book_id">
                  Buku kas tujuan
                </label>
                <select id="cash_book_id" name="cash_book_id" required className="input">
                  <option value="">— pilih buku kas —</option>
                  {(books ?? []).map((b: Record<string, unknown>) => (
                    <option key={String(b.id)} value={String(b.id)}>
                      {(b.regions as { region_code?: string } | null)?.region_code ?? ""} · {String(b.name)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="file">
                  File Excel (.xlsx)
                </label>
                <input id="file" name="file" type="file" accept=".xlsx" required className="input text-xs" />
              </div>
              <button className="btn-primary w-full">Upload & validasi</button>
              <p className="text-[11px] text-slate-400">
                Baris dengan region lain otomatis ditolak karena buku kas menentukan daerah (ISO-02, IMP-02).
              </p>
            </form>
          </Card>

          <Card>
            <SectionTitle>Kolom template</SectionTitle>
            <ul className="space-y-1 text-xs text-slate-500">
              {IMPORT_COLUMNS.map((c) => (
                <li key={c.key} className="flex justify-between gap-2">
                  <span className="font-mono text-slate-700">{c.header}</span>
                  <span className="text-right text-[11px]">{c.required ? "wajib" : c.note ?? ""}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <SectionTitle hint="IMP-05">Riwayat batch</SectionTitle>
            <ul className="divide-y divide-slate-100 text-sm">
              {(batches ?? []).map((b: Record<string, unknown>) => (
                <li key={String(b.id)} className="py-2">
                  <Link href={`/import?id=${b.id}`} className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-slate-700">{String(b.file_name)}</span>
                      <span className="text-[11px] text-slate-400">{formatDateTime(String(b.created_at))}</span>
                    </span>
                    <Badge
                      tone={
                        b.status === "COMMITTED"
                          ? "green"
                          : b.status === "ROLLED_BACK"
                            ? "red"
                            : b.status === "VALIDATED"
                              ? "teal"
                              : "amber"
                      }
                    >
                      {String(b.status)}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
            {!batches?.length ? <EmptyState>Belum ada import.</EmptyState> : null}
          </Card>
        </div>

        <div className="lg:col-span-2">
          {!batch ? (
            <Card>
              <Notice tone="slate" title="Alur import">
                1) Unduh template dan isi satu baris per mutasi kas/bank. 2) Upload ke buku kas tujuan. 3) Periksa
                preview: error per baris/kolom. 4) Commit hanya bila bersih, atau centang commit baris valid. 5)
                Rollback kapan pun selama periode belum terkunci.
              </Notice>
              <div className="mt-4 grid gap-2 sm:grid-cols-3 text-xs text-slate-500">
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="font-semibold text-slate-700">Validasi</div>
                  COA aktif & posting, kode event daerah, PPN/PPh, tanggal & periode, NPWP 16 digit, duplikat.
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="font-semibold text-slate-700">Commit</div>
                  Setiap baris valid menjadi buku kas + jurnal double-entry (AKN-01).
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="font-semibold text-slate-700">Rollback</div>
                  Void otomatis seluruh transaksi batch, dengan jurnal balik (INT-02).
                </div>
              </div>
            </Card>
          ) : (
            <Card bodyClassName="p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">{String(batch.file_name)}</h2>
                  <p className="text-xs text-slate-500">
                    {(batch.regions as { region_code?: string } | null)?.region_code ?? ""} · {String(batch.row_count)} baris ·{" "}
                    {String(batch.valid_count)} valid · {String(batch.error_count)} error
                  </p>
                </div>
                <Badge tone={batch.status === "COMMITTED" ? "green" : batch.status === "ROLLED_BACK" ? "red" : "amber"}>
                  {String(batch.status)}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
                {batch.status !== "COMMITTED" && batch.status !== "ROLLED_BACK" ? (
                  <form action={commitImport} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="import_id" value={String(batch.id)} />
                    {Number(batch.error_count) > 0 ? (
                      <label className="flex items-center gap-1.5 text-xs text-slate-600">
                        <input type="checkbox" name="allow_partial" value="1" />
                        Commit baris valid saja (IMP-04)
                      </label>
                    ) : null}
                    <button className="btn-primary">Commit batch</button>
                  </form>
                ) : null}
                {batch.status === "COMMITTED" ? (
                  <form action={rollbackImport}>
                    <input type="hidden" name="import_id" value={String(batch.id)} />
                    <button className="btn-danger">Rollback batch</button>
                  </form>
                ) : null}
                {batch.note ? <span className="text-xs text-slate-500">{String(batch.note)}</span> : null}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="th">#</th>
                      <th className="th">Tanggal</th>
                      <th className="th">Bukti</th>
                      <th className="th">COA</th>
                      <th className="th">Uraian</th>
                      <th className="th num">Debit</th>
                      <th className="th num">Kredit</th>
                      <th className="th">Validasi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className={`border-b border-slate-50 last:border-0 ${row.is_valid ? "" : "bg-rose-50/40"}`}>
                        <td className="td text-slate-400">{row.row_no}</td>
                        <td className="td">{row.payload.tanggal}</td>
                        <td className="td">{row.payload.no_bukti}</td>
                        <td className="td font-mono">{row.payload.coa}</td>
                        <td className="td max-w-[220px] truncate">{row.payload.uraian}</td>
                        <td className="td num">{row.payload.debit}</td>
                        <td className="td num">{row.payload.kredit}</td>
                        <td className="td">
                          {row.is_valid ? (
                            <Badge tone="green">OK</Badge>
                          ) : (
                            <ul className="max-w-[260px] space-y-0.5 text-[10px] text-rose-700">
                              {row.errors.map((e, i) => (
                                <li key={i}>
                                  {e.field}: {e.message}
                                </li>
                              ))}
                            </ul>
                          )}
                          {row.is_valid && row.errors.length ? (
                            <ul className="max-w-[260px] text-[10px] text-amber-700">
                              {row.errors.map((e, i) => (
                                <li key={i}>{e.message}</li>
                              ))}
                            </ul>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!rows.length ? <EmptyState>Tidak ada baris pada batch ini.</EmptyState> : null}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
