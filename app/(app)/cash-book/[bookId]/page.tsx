import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth, assertRegionAccess } from "@/lib/auth";
import { loadCashBookLedger } from "@/lib/report-data";
import { currentPeriod, formatDate, money, monthBounds, monthName } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { Flash } from "@/components/flash";
import { createCashEntry, postCashEntry, updateCashEntry, voidCashEntry } from "@/lib/actions/cash";
import { PPH_JENIS } from "@/lib/types";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function one(params: SearchParams, key: string): string {
  const value = params[key];
  return typeof value === "string" ? value : "";
}

type EntryRow = {
  entry_id: string;
  entry_date: string;
  no_bukti: string | null;
  event_code: string | null;
  description: string;
  coa_code: string;
  coa_name: string | null;
  debit: number;
  credit: number;
  status: "DRAFT" | "POSTED" | "VOID";
  journal_no: string | null;
  balance: number;
};

export default async function CashBookDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { bookId } = await params;
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();

  const { data: book } = await supabase
    .from("cash_books")
    .select("id,region_id,coa_code,name,opening_balance,opening_date,regions(region_code,name)")
    .eq("id", bookId)
    .maybeSingle();

  if (!book) notFound();
  assertRegionAccess(profile, book.region_id);

  const now = currentPeriod();
  const year = Number(one(sp, "year")) || now.year;
  const month = Number(one(sp, "month")) || now.month;
  const { from, to } = monthBounds(year, month);
  const coaFilter = one(sp, "coa");
  const principal = one(sp, "principal");
  const q = one(sp, "q").toLowerCase();
  const editId = one(sp, "edit");

  const [ledger, { data: coaData }, { data: eventData }, { data: principals }, { data: books }] =
    await Promise.all([
      loadCashBookLedger(supabase, bookId, from, to),
      supabase
        .from("coa")
        .select("code,name,level,is_posting,is_active")
        .eq("is_posting", true)
        .eq("is_active", true)
        .order("code"),
      supabase
        .from("event_codes")
        .select("code,description,principal_code,sales_type")
        .eq("region_id", book.region_id)
        .neq("status", "VOID")
        .order("code", { ascending: false })
        .limit(300),
      supabase.from("principals").select("code,name").eq("is_active", true).order("code"),
      supabase
        .from("cash_books")
        .select("id,name")
        .eq("region_id", book.region_id)
        .eq("is_active", true)
        .order("name"),
    ]);

  const rows = (ledger as EntryRow[]).filter((row) => {
    if (coaFilter && row.coa_code !== coaFilter) return false;
    if (principal && !(row.event_code ?? "").startsWith(`${principal}-`)) return false;
    if (q && !`${row.description} ${row.no_bukti ?? ""} ${row.event_code ?? ""}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const closing = ledger.length ? Number((ledger[ledger.length - 1] as EntryRow).balance) : Number(book.opening_balance);
  const totalIn = rows.filter((r) => r.status !== "VOID").reduce((s, r) => s + Number(r.debit), 0);
  const totalOut = rows.filter((r) => r.status !== "VOID").reduce((s, r) => s + Number(r.credit), 0);

  let editEntry: Record<string, unknown> | null = null;
  if (editId) {
    const { data } = await supabase.from("cash_entries").select("*").eq("id", editId).eq("status", "DRAFT").maybeSingle();
    if (data && data.region_id === book.region_id) editEntry = data;
  }

  const coaOptions = (coaData ?? []) as { code: string; name: string }[];
  const eventOptions = (eventData ?? []) as { code: string; description: string | null; principal_code: string }[];
  const backTo = `/cash-book/${bookId}?year=${year}&month=${month}`;

  return (
    <div>
      <PageHeader
        title={book.name}
        description={
          <>
            {(book.regions as { name?: string; region_code?: string } | null)?.name ?? ""} · akun{" "}
            <span className="font-mono">{book.coa_code}</span> · saldo awal {formatDate(book.opening_date)}
          </>
        }
      >
        <Link href={`/journals?year=${year}&month=${month}`} className="btn-secondary">
          Jurnal
        </Link>
        <Link href={`/api/export?type=cashbook&book=${bookId}&year=${year}&month=${month}`} className="btn-secondary">
          Unduh Excel
        </Link>
      </PageHeader>

      <Flash error={one(sp, "error")} ok={one(sp, "ok")} />

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <div className="card p-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Masuk</div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums text-emerald-700">{money(totalIn)}</div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Keluar</div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums text-rose-700">{money(totalOut)}</div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Saldo akhir {monthName(month)}</div>
          <div className={`mt-0.5 text-lg font-semibold tabular-nums ${closing < 0 ? "text-rose-700" : ""}`}>
            {money(closing)}
          </div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Draft</div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums">
            {rows.filter((r) => r.status === "DRAFT").length}
          </div>
        </div>
      </div>

      <Card className="mb-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
            {editEntry ? "Edit draft" : "Input transaksi"}
          </h2>
          {editEntry ? (
            <Link href={backTo} className="link text-xs">
              Batal edit
            </Link>
          ) : null}
        </div>

        <form action={editEntry ? updateCashEntry : createCashEntry} className="space-y-3">
          <input type="hidden" name="redirect_to" value={backTo} />
          <input type="hidden" name="cash_book_id" value={bookId} />
          {editEntry ? <input type="hidden" name="entry_id" value={String(editEntry.id)} /> : null}

          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className="label" htmlFor="entry_date">
                Tanggal
              </label>
              <input
                id="entry_date"
                name="entry_date"
                type="date"
                required
                defaultValue={String(editEntry?.entry_date ?? `${year}-${String(month).padStart(2, "0")}-01`)}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="no_bukti">
                No. Bukti
              </label>
              <input
                id="no_bukti"
                name="no_bukti"
                defaultValue={String(editEntry?.no_bukti ?? "")}
                className="input"
                placeholder="mis. BKK-001"
              />
            </div>
            <div>
              <label className="label" htmlFor="event_code">
                Kode Event
              </label>
              <select
                id="event_code"
                name="event_code"
                defaultValue={String(editEntry?.event_code ?? "")}
                className="input"
              >
                <option value="">— tanpa kode event —</option>
                {eventOptions.map((ev) => (
                  <option key={ev.code} value={ev.code}>
                    {ev.code} {ev.description ? `· ${ev.description}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="coa_code">
                Akun lawan (COA)
              </label>
              <select
                id="coa_code"
                name="coa_code"
                required
                defaultValue={String(editEntry?.coa_code ?? "")}
                className="input"
              >
                <option value="">— pilih akun —</option>
                {coaOptions.map((coa) => (
                  <option key={coa.code} value={coa.code}>
                    {coa.code} · {coa.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="description">
              Uraian
            </label>
            <input
              id="description"
              name="description"
              required
              defaultValue={String(editEntry?.description ?? "")}
              className="input"
              placeholder="Uraian transaksi"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className="label" htmlFor="debit">
                Debit (masuk)
              </label>
              <input
                id="debit"
                name="debit"
                inputMode="decimal"
                defaultValue={editEntry && Number(editEntry.debit) > 0 ? money(editEntry.debit as number) : ""}
                className="input text-right tabular-nums"
                placeholder="0,00"
              />
            </div>
            <div>
              <label className="label" htmlFor="credit">
                Kredit (keluar)
              </label>
              <input
                id="credit"
                name="credit"
                inputMode="decimal"
                defaultValue={editEntry && Number(editEntry.credit) > 0 ? money(editEntry.credit as number) : ""}
                className="input text-right tabular-nums"
                placeholder="0,00"
              />
            </div>
            <div>
              <label className="label" htmlFor="ppn_flag">
                PPN
              </label>
              <select id="ppn_flag" name="ppn_flag" defaultValue={String(editEntry?.ppn_flag ?? "")} className="input">
                <option value="">— tidak terkait PPN —</option>
                <option value="PPN">PPN</option>
                <option value="NON_PPN">NON_PPN</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ppn_amount">
                Nilai PPN
              </label>
              <input
                id="ppn_amount"
                name="ppn_amount"
                inputMode="decimal"
                defaultValue={editEntry?.ppn_amount ? money(editEntry.ppn_amount as number) : ""}
                className="input text-right tabular-nums"
                placeholder="0,00"
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label" htmlFor="ppn_reason">
                Alasan NON_PPN (wajib bila NON_PPN)
              </label>
              <input
                id="ppn_reason"
                name="ppn_reason"
                defaultValue={String(editEntry?.ppn_reason ?? "")}
                className="input"
                placeholder="mis. penggantian biaya, bukan penyerahan BKP/JKP"
              />
            </div>
            <div className="text-xs text-slate-400 md:pt-6">
              PPN keluaran otomatis ke akun bertipe <span className="font-mono">PPN_KELUARAN</span> (2-230).
            </div>
          </div>

          <details className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-600">
              Data PPh (wajib dipilih eksplisit — PJK-05)
            </summary>
            <div className="mt-3 grid gap-3 md:grid-cols-4">
              <div>
                <label className="label" htmlFor="pph_jenis">
                  Jenis PPh
                </label>
                <select id="pph_jenis" name="pph_jenis" defaultValue={String(editEntry?.pph_jenis ?? "TIDAK_ADA")} className="input">
                  {PPH_JENIS.map((jenis) => (
                    <option key={jenis} value={jenis}>
                      {jenis}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="pph_arah">
                  Arah
                </label>
                <select id="pph_arah" name="pph_arah" defaultValue={String(editEntry?.pph_arah ?? "")} className="input">
                  <option value="">—</option>
                  <option value="DIPOTONG_PIHAK_LAIN">Dipotong pihak lain</option>
                  <option value="KAMI_POTONG">Kami potong</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="pph_dpp">
                  DPP
                </label>
                <input id="pph_dpp" name="pph_dpp" inputMode="decimal" className="input text-right tabular-nums" />
              </div>
              <div>
                <label className="label" htmlFor="pph_tarif">
                  Tarif (%)
                </label>
                <input id="pph_tarif" name="pph_tarif" inputMode="decimal" className="input text-right tabular-nums" placeholder="2" />
              </div>
              <div>
                <label className="label" htmlFor="pph_amount">
                  Jumlah PPh
                </label>
                <input id="pph_amount" name="pph_amount" inputMode="decimal" className="input text-right tabular-nums" />
              </div>
              <div>
                <label className="label" htmlFor="pph_bukti_no">
                  No. Bukti Potong
                </label>
                <input id="pph_bukti_no" name="pph_bukti_no" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="pph_masa">
                  Masa Pajak
                </label>
                <input id="pph_masa" name="pph_masa" className="input" placeholder="mis. 11/2026" />
              </div>
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              name="post_now"
              value="1"
              className="btn-primary"
            >
              {editEntry ? "Simpan & jurnal" : "Simpan & jurnal"}
            </button>
            {!editEntry ? (
              <button type="submit" className="btn-secondary">
                Simpan draft
              </button>
            ) : null}
            <span className="text-xs text-slate-400">
              Draft bisa diedit; setelah dijurnal koreksi hanya lewat void (INT-02).
            </span>
          </div>
        </form>
      </Card>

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
            <label className="label" htmlFor="coa">
              COA
            </label>
            <select id="coa" name="coa" defaultValue={coaFilter} className="input w-52">
              <option value="">Semua akun</option>
              {coaOptions.map((coa) => (
                <option key={coa.code} value={coa.code}>
                  {coa.code} · {coa.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="principal">
              Principal
            </label>
            <select id="principal" name="principal" defaultValue={principal} className="input w-36">
              <option value="">Semua</option>
              {(principals ?? []).map((p: { code: string; name: string }) => (
                <option key={p.code} value={p.code}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="q">
              Cari
            </label>
            <input id="q" name="q" defaultValue={one(sp, "q")} className="input w-44" placeholder="uraian / bukti" />
          </div>
          <button className="btn-secondary">Terapkan</button>
          <Link href={`/cash-book/${bookId}`} className="btn-ghost text-xs">
            Reset
          </Link>
        </form>
      </Card>

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Tanggal</th>
                <th className="th">No. Bukti</th>
                <th className="th">Kode Event</th>
                <th className="th min-w-[220px]">Uraian</th>
                <th className="th">COA</th>
                <th className="th num">Debit</th>
                <th className="th num">Kredit</th>
                <th className="th num">Saldo</th>
                <th className="th">Status</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.entry_id}
                  className={`border-b border-slate-50 last:border-0 ${
                    row.status === "VOID" ? "text-slate-400 line-through" : ""
                  }`}
                >
                  <td className="td">{formatDate(row.entry_date)}</td>
                  <td className="td text-xs">{row.no_bukti ?? "-"}</td>
                  <td className="td font-mono text-xs">{row.event_code ?? "-"}</td>
                  <td className="td max-w-[300px] truncate">{row.description}</td>
                  <td className="td text-xs">
                    <span className="font-mono">{row.coa_code}</span>
                    <div className="truncate text-[11px] text-slate-400">{row.coa_name}</div>
                  </td>
                  <td className="td num">{Number(row.debit) ? money(row.debit) : ""}</td>
                  <td className="td num">{Number(row.credit) ? money(row.credit) : ""}</td>
                  <td className="td num">{money(row.balance)}</td>
                  <td className="td">
                    {row.status === "POSTED" ? (
                      <Badge tone="green">Posted</Badge>
                    ) : row.status === "DRAFT" ? (
                      <Badge tone="amber">Draft</Badge>
                    ) : (
                      <Badge tone="red">Void</Badge>
                    )}
                    {row.journal_no ? (
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">{row.journal_no}</div>
                    ) : null}
                  </td>
                  <td className="td">
                    <div className="flex items-center gap-1">
                      {row.status === "DRAFT" ? (
                        <>
                          <Link
                            href={`/cash-book/${bookId}?year=${year}&month=${month}&edit=${row.entry_id}`}
                            className="link text-xs"
                          >
                            Edit
                          </Link>
                          <form action={postCashEntry}>
                            <input type="hidden" name="entry_id" value={row.entry_id} />
                            <input type="hidden" name="redirect_to" value={backTo} />
                            <button className="btn-primary px-2 py-0.5 text-[11px]">Posting</button>
                          </form>
                        </>
                      ) : null}
                      {row.status === "POSTED" ? (
                        <details className="relative">
                          <summary className="cursor-pointer text-xs text-rose-600">Void</summary>
                          <form
                            action={voidCashEntry}
                            className="absolute right-0 z-20 mt-1 w-56 space-y-1 rounded-md border border-slate-200 bg-white p-2 shadow-lg"
                          >
                            <input type="hidden" name="entry_id" value={row.entry_id} />
                            <input type="hidden" name="redirect_to" value={backTo} />
                            <input
                              name="reason"
                              required
                              minLength={5}
                              placeholder="Alasan void (wajib)"
                              className="input text-xs"
                            />
                            <button className="btn-danger w-full py-1 text-[11px]">
                              Void + jurnal balik
                            </button>
                          </form>
                        </details>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length ? <EmptyState>Tidak ada transaksi pada filter ini.</EmptyState> : null}
        </div>
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        {rows.length} baris · buku untuk akun {book.coa_code} · {books?.length ?? 0} buku kas aktif di daerah ini.
      </p>
    </div>
  );
}
