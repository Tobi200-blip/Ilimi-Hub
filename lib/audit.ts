import type { PoolClient } from "pg";
import type { CurrentUser } from "@/lib/session";

/**
 * Writes one line to the audit log. Call it inside the same withTenant transaction as the change,
 * so the log entry and the change succeed or fail together.
 */
export async function audit(
  c: PoolClient,
  user: Pick<CurrentUser, "schoolId" | "userId" | "fullName">,
  e: { action: string; summary: string; entity?: string; entityId?: string; before?: unknown; after?: unknown }
) {
  await c.query(
    `insert into audit_log (school_id, actor_id, actor_name, action, entity, entity_id, summary, before, after)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      user.schoolId,
      user.userId,
      user.fullName,
      e.action,
      e.entity ?? null,
      e.entityId ?? null,
      e.summary,
      e.before === undefined ? null : JSON.stringify(e.before),
      e.after === undefined ? null : JSON.stringify(e.after),
    ]
  );
}
