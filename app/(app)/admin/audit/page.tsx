import { requireSysadmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; table?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireSysadmin();

  let query = supabase
    .from("audit_logs")
    .select("id,occurred_at,actor_email,action,table_name,record_id,region_id,before,after,ip,note")
    .order("occurred_at", { ascending: false })
    .limit(200);

  if (sp.action) query = query.ilike("action", `%${sp.action}%`);
  if (sp.table) query = query.eq("table_name", sp.table);

  const { data: logs } = await query;

  return (
    <div>
      <PageHeader
        title="Audit Log"
        description="Append-only: siapa, kapan, aksi, tabel, daerah, nilai sebelum/sesudah, IP (INT-03/INT-04)."
      />

      <Card className="mb-4" bodyClassName="p-3">
        <form className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="action">
              Aksi
            </label>
            <input id="action" name="action" defaultValue={sp.action ?? ""} className="input w-44" placeholder="LOGIN / VOID / IMPORT" />
          </div>
          <div>
            <label className="label" htmlFor="table">
              Tabel
            </label>
            <select id="table" name="table" defaultValue={sp.table ?? ""} className="input w-44">
              <option value="">Semua</option>
              {["cash_entries", "journals", "coa", "users", "periods", "imports", "event_codes", "po_progress", "tax_documents", "regions"].map(
                (t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ),
              )}
            </select>
          </div>
          <button className="btn-secondary">Filter</button>
        </form>
      </Card>

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Waktu</th>
                <th className="th">Aktor</th>
                <th className="th">Aksi</th>
                <th className="th">Tabel</th>
                <th className="th">Record</th>
                <th className="th">IP</th>
                <th className="th">Catatan</th>
              </tr>
            </thead>
            <tbody>
              {(logs ?? []).map((log: Record<string, unknown>) => (
                <tr key={String(log.id)} className="border-b border-slate-50 last:border-0 align-top">
                  <td className="td whitespace-nowrap">{formatDateTime(String(log.occurred_at))}</td>
                  <td className="td max-w-[160px] truncate">{String(log.actor_email ?? "system")}</td>
                  <td className="td">
                    <Badge
                      tone={
                        String(log.action).includes("FAILED")
                          ? "red"
                          : String(log.action).includes("DELETE") || String(log.action).includes("VOID")
                            ? "amber"
                            : "slate"
                      }
                    >
                      {String(log.action)}
                    </Badge>
                  </td>
                  <td className="td font-mono">{String(log.table_name ?? "—")}</td>
                  <td className="td max-w-[120px] truncate font-mono text-[10px]">{String(log.record_id ?? "—")}</td>
                  <td className="td font-mono text-[10px]">{String(log.ip ?? "—")}</td>
                  <td className="td max-w-[240px] truncate">{String(log.note ?? "—")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!logs?.length ? <EmptyState>Belum ada audit log.</EmptyState> : null}
        </div>
      </Card>
    </div>
  );
}
