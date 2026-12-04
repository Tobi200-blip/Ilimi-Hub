import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { naira, prettyTime } from "@/lib/dates";
import { badge, card } from "@/lib/ui";
import { BRAND_NAME } from "@/lib/brand";

type Row = { id: string; kind: string; amount: string; channel: string | null; note: string | null; created_at: Date };

const KIND: Record<string, string> = { topup: "Top-up", charge: "Message sent", refund: "Refund", adjustment: "Adjustment" };

export default async function BillingPage() {
  const user = await requireUser("proprietor", "admin");
  const { balance, rows } = await withTenant(user.schoolId, async (c) => ({
    balance: Number((await c.query<{ b: string }>("select wallet_balance() as b")).rows[0].b),
    rows: (
      await c.query<Row>(
        "select id, kind, amount, channel, note, created_at from message_ledger order by created_at desc, id limit 50"
      )
    ).rows,
  }));

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Messages</h1>
        <p className="text-sm text-neutral-500">Your school&apos;s message balance.</p>
      </div>

      <section className={card}>
        <p className="text-sm text-neutral-500">Message balance</p>
        <p className="text-3xl font-semibold">{naira(balance)}</p>
        <p className="mt-3 text-sm text-neutral-600">
          Parents with an app login get alerts in the app for free. SMS and WhatsApp alerts are coming soon, and each
          one will be charged to this balance. Top-ups are added by the {BRAND_NAME} team for now; paying online is coming.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">History</h2>
        {rows.length === 0 ? (
          <div className={`${card} text-sm text-neutral-600`}>No activity yet.</div>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => {
              const amt = Number(r.amount);
              return (
                <li key={r.id} className={`${card} flex items-start justify-between gap-3`}>
                  <div className="min-w-0">
                    <p className="font-medium">
                      {KIND[r.kind] ?? r.kind}
                      {r.channel && <span className={`${badge} ml-2 uppercase`}>{r.channel}</span>}
                    </p>
                    <p className="truncate text-sm text-neutral-500">{r.note ?? ""}</p>
                    <p className="text-xs text-neutral-400">{prettyTime(r.created_at)}</p>
                  </div>
                  <p className={`shrink-0 font-semibold ${amt >= 0 ? "text-green-700" : "text-neutral-700"}`}>
                    {amt >= 0 ? "+" : "−"}
                    {naira(Math.abs(amt))}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
