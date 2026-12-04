import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { prettyTime } from "@/lib/dates";
import ActionForm from "@/components/ActionForm";
import { btnSecondary, card } from "@/lib/ui";
import { markAllRead } from "./actions";

type Row = { id: string; title: string | null; message: string; created_at: Date; read_at: Date | null };

export default async function NotificationsPage() {
  const user = await requireUser();
  const rows = await withTenant(user.schoolId, async (c) =>
    (
      await c.query<Row>(
        `select id, title, message, created_at, read_at from notifications
         where user_id = $1 and channel = 'in_app' order by created_at desc limit 50`,
        [user.userId]
      )
    ).rows
  );
  const unread = rows.filter((r) => !r.read_at).length;

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Alerts</h1>
          <p className="text-sm text-neutral-500">{unread > 0 ? `${unread} unread` : "You're all caught up."}</p>
        </div>
        {unread > 0 && (
          <ActionForm action={markAllRead}>
            <button className={btnSecondary}>Mark all as read</button>
          </ActionForm>
        )}
      </div>

      {rows.length === 0 ? (
        <div className={`${card} text-sm text-neutral-600`}>
          Nothing yet. When your child is marked absent or late, you&apos;ll see it here.
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className={`${card} ${r.read_at ? "" : "border-l-4 border-l-red-500"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <p className={`min-w-0 ${r.read_at ? "font-medium" : "font-semibold"}`}>{r.title ?? "Alert"}</p>
                <time className="shrink-0 text-xs text-neutral-500" dateTime={new Date(r.created_at).toISOString()}>
                  {prettyTime(r.created_at)}
                </time>
              </div>
              <p className="mt-1 text-sm text-neutral-600">{r.message}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
