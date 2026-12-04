import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth, assertRegionAccess } from "@/lib/auth";
import { formatDate, formatDateTime, money } from "@/lib/format";
import { Badge, Card, EmptyState, Flash, PageHeader, SectionTitle } from "@/components/ui";
import { uploadAttachment, attachmentUrl } from "@/lib/actions/attachment";
import { reverseJournalAction } from "@/lib/actions/journal";

export const dynamic = "force-dynamic";

export default async function JournalDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ journalId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { journalId } = await params;
  const sp = await searchParams;
  const { supabase, profile } = await requireAuth();

  const { data: journal } = await supabase
    .from("journals")
    .select("*, regions(region_code,name)")
    .eq("id", journalId)
    .maybeSingle();

  if (!journal) notFound();
  assertRegionAccess(profile, journal.region_id);

  const [{ data: lines }, { data: attachments }] = await Promise.all([
    supabase
      .from("journal_lines")
      .select("id,coa_code,debit,credit,description,coa(name)")
      .eq("journal_id", journalId)
      .order("id"),
    supabase
      .from("attachments")
      .select("id,file_name,size_bytes,created_at")
      .eq("journal_id", journalId)
      .order("created_at", { ascending: false }),
  ]);

  const rows = (lines ?? []) as unknown as {
    id: string;
    coa_code: string;
    debit: number;
    credit: number;
    description: string | null;
    coa: { name: string }[] | null;
  }[];
  const totalDebit = rows.reduce((s, l) => s + Number(l.debit), 0);
  const totalCredit = rows.reduce((s, l) => s + Number(l.credit), 0);
  const backTo = `/journals/${journalId}`;

  return (
    <div>
      <PageHeader
        title={String(journal.journal_no)}
        description={`${formatDate(String(journal.journal_date))} · ${String(journal.source)} · ${
          (journal.regions as { region_code?: string } | null)?.region_code ?? "-"
        }`}
      >
        <Link href={`/journals?year=${String(journal.journal_date).slice(0, 4)}&month=${Number(String(journal.journal_date).slice(5, 7))}`} className="btn-secondary">
          Kembali
        </Link>
      </PageHeader>

      <Flash error={sp.error} ok={sp.ok} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" bodyClassName="p-0">
          <div className="border-b border-slate-100 p-4">
            <div className="text-sm text-slate-600">{String(journal.description ?? "-")}</div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <Badge tone={journal.reversal_of ? "amber" : "green"}>
                {journal.reversal_of ? "Jurnal balik" : String(journal.status)}
              </Badge>
              {journal.event_code ? <span className="font-mono">{String(journal.event_code)}</span> : null}
              <span>Dibuat {formatDateTime(String(journal.created_at))}</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Akun</th>
                  <th className="th">Keterangan</th>
                  <th className="th num">Debit</th>
                  <th className="th num">Kredit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((line) => (
                  <tr key={line.id} className="border-b border-slate-50 last:border-0">
                    <td className="td">
                      <span className="font-mono text-xs">{line.coa_code}</span>
                      <div className="text-[11px] text-slate-500">{line.coa?.[0]?.name}</div>
                    </td>
                    <td className="td max-w-[280px] truncate text-xs text-slate-500">{line.description ?? "-"}</td>
                    <td className="td num">{Number(line.debit) ? money(line.debit) : ""}</td>
                    <td className="td num">{Number(line.credit) ? money(line.credit) : ""}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="td" colSpan={2}>
                    Total
                  </td>
                  <td className="td num">{money(totalDebit)}</td>
                  <td className="td num">{money(totalCredit)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 p-3 text-xs text-slate-500">
            {Math.abs(totalDebit - totalCredit) < 0.005 ? (
              <span className="text-emerald-700">Jurnal seimbang (AKN-01).</span>
            ) : (
              <span className="text-rose-700">Jurnal tidak seimbang — hubungi Sysadmin.</span>
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <SectionTitle hint="INT-05">Lampiran bukti</SectionTitle>
            <ul className="space-y-2">
              {(attachments ?? []).map((att: Record<string, unknown>) => (
                <li key={String(att.id)} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-slate-600">{String(att.file_name)}</span>
                  <form action={attachmentUrl}>
                    <input type="hidden" name="attachment_id" value={String(att.id)} />
                    <input type="hidden" name="redirect_to" value={backTo} />
                    <button className="link text-xs">Buka</button>
                  </form>
                </li>
              ))}
              {!attachments?.length ? <EmptyState>Belum ada lampiran.</EmptyState> : null}
            </ul>
            <form action={uploadAttachment} className="mt-3 space-y-2">
              <input type="hidden" name="journal_id" value={journalId} />
              <input type="hidden" name="redirect_to" value={backTo} />
              <input type="file" name="file" required className="input text-xs" />
              <button className="btn-secondary w-full text-xs">Unggah</button>
            </form>
            <p className="mt-2 text-[11px] text-slate-400">
              Bucket privat, tautan bertanda tangan 60 detik, path memuat region_id.
            </p>
          </Card>

          {profile.role === "SYSADMIN" && !journal.reversal_of && journal.source === "MANUAL" ? (
            <Card>
              <SectionTitle hint="INT-02">Koreksi</SectionTitle>
              <form action={reverseJournalAction} className="space-y-2">
                <input type="hidden" name="journal_id" value={journalId} />
                <input type="hidden" name="redirect_to" value={backTo} />
                <input name="reason" required minLength={5} placeholder="Alasan koreksi (wajib)" className="input text-xs" />
                <button className="btn-danger w-full text-xs">Buat jurnal balik</button>
              </form>
              <p className="mt-2 text-[11px] text-slate-400">
                Jurnal asli tidak dihapus; jurnal balik dicatat di periode berjalan.
              </p>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
