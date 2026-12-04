import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { card } from "@/lib/ui";

type Row = { id: string; actor_name: string; summary: string; action: string; when: string };

export default async function ActivityPage() {
  const user = await requireUser("proprietor", "admin");
  const rows = await withTenant(user.schoolId, async (c) =>
    (
      await c.query<Row>(
        `select id, actor_name, summary, action,
                to_char(created_at at time zone 'Africa/Lagos', 'DD Mon YYYY, HH24:MI') as when
         from audit_log order by created_at desc limit 100`
      )
    ).rows
  );

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Activity log</h1>
        <p className="text-sm text-neutral-500">
          A record of important changes: published results edited, report cards published, attendance corrected and message credit added. It can&apos;t be edited or deleted.
        </p>
      </div>
      {rows.length === 0 ? (
        <div className={`${card} text-sm text-neutral-600`}>Nothing here yet.</div>
      ) : (
        <ul className={`${card} divide-y divide-neutral-100 !p-0`}>
          {rows.map((r) => (
            <li key={r.id} className="space-y-0.5 px-4 py-3">
              <p className="text-sm font-medium">{r.summary}</p>
              <p className="text-xs text-neutral-500">
                {r.actor_name} · {r.when}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
