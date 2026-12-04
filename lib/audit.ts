import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "./supabase/admin";

type AuditInput = {
  action: string;
  tableName?: string | null;
  recordId?: string | null;
  regionId?: string | null;
  actorId?: string | null;
  actorEmail?: string | null;
  before?: unknown;
  after?: unknown;
  note?: string | null;
  ip?: string | null;
};

/** Never throws: an audit failure must not break the business action. */
export async function logAudit(input: AuditInput): Promise<void> {
  try {
    const h = await headers();
    const ip =
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      h.get("x-real-ip") ||
      null;
    const userAgent = h.get("user-agent");
    const db = createAdminClient();
    await db.from("audit_logs").insert({
      action: input.action,
      ip: input.ip ?? ip,
      table_name: input.tableName ?? null,
      record_id: input.recordId ?? null,
      region_id: input.regionId ?? null,
      actor_id: input.actorId ?? null,
      actor_email: input.actorEmail ?? null,
      before: input.before ?? null,
      after: input.after ?? null,
      user_agent: userAgent,
      note: input.note ?? null,
    });
  } catch (error) {
    console.error("[audit] gagal menulis audit log", error);
  }
}
