import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { UUID_RE } from "@/lib/form";
import PrintButton from "@/components/PrintButton";
import { card } from "@/lib/ui";
import { naira } from "@/lib/dates";
import { METHOD_LABEL } from "@/lib/fees";

export default async function ReceiptPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const user = await requireUser("proprietor", "admin", "parent");
  const { paymentId } = await params;
  if (!UUID_RE.test(paymentId)) notFound();

  const p = await withTenant(user.schoolId, async (c) => {
    const r = (
      await c.query<{
        id: string; amount: string; method: string | null; status: string; receipt_no: string | null; manual_ref: string | null;
        when: string; student_id: string; student: string; admission_no: string; class_name: string | null; term: string; session: string;
        recorded_by: string | null; balance: number | null; reversed_on: string | null;
      }>(
        `select p.id, p.amount::text, p.method, p.status, p.receipt_no, p.manual_ref,
                to_char(p.paid_at at time zone 'Africa/Lagos', 'DD Mon YYYY, HH24:MI') as "when",
                s.id as student_id, s.full_name as student, s.admission_no, cl.name as class_name, t.name as term, a.name as session,
                u.full_name as recorded_by,
                (select b.balance::float8 from fee_balances b where b.student_id = p.student_id and b.term_id = p.term_id) as balance,
                to_char(p.reversed_at at time zone 'Africa/Lagos', 'DD Mon YYYY') as reversed_on
         from payments p
         join students s on s.id = p.student_id and s.school_id = p.school_id
         join terms t on t.id = p.term_id and t.school_id = p.school_id
         join academic_sessions a on a.id = t.session_id and a.school_id = t.school_id
         left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
         left join users u on u.id = p.recorded_by and u.school_id = p.school_id
         where p.id = $1 and p.status in ('success', 'refunded')`,
        [paymentId]
      )
    ).rows[0];
    if (!r) return null;
    if (user.role === "parent") {
      const g = await c.query("select 1 from student_guardians where student_id = $1 and parent_id = $2", [r.student_id, user.userId]);
      if (g.rowCount === 0) return null;
    }
    return r;
  });
  if (!p) notFound();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/fees/student/${p.student_id}`} className="text-sm text-neutral-500 underline">
          ← Back
        </Link>
        <PrintButton />
      </div>
      {p.status === "refunded" && (
        <div role="status" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
          This payment was reversed on {p.reversed_on}. It no longer counts towards the balance.
        </div>
      )}
      <article className={`${card} space-y-5 print:border-0 print:p-0 print:shadow-none`} aria-label="Receipt">
        <header className="space-y-1 border-b border-neutral-200 pb-4 text-center">
          <p className="text-lg font-bold">{user.schoolName}</p>
          <p className="text-sm font-medium uppercase tracking-wide text-neutral-600">Payment receipt</p>
          <p className="font-mono text-sm">{p.receipt_no}</p>
        </header>
        <dl className="space-y-2 text-sm">
          {[
            ["Received from / for", p.student],
            ["Admission no.", p.admission_no],
            ["Class", p.class_name ?? "—"],
            ["Term", `${p.term}, ${p.session}`],
            ["Date", p.when],
            ["Method", METHOD_LABEL[p.method ?? ""] ?? p.method ?? "—"],
            ...(p.manual_ref ? [["Reference", p.manual_ref]] : []),
            ...(p.recorded_by ? [["Received by", p.recorded_by]] : []),
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-neutral-500">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="rounded-lg bg-neutral-50 p-4 text-center">
          <p className="text-xs text-neutral-500">Amount paid</p>
          <p className="text-2xl font-bold">{naira(p.amount)}</p>
        </div>
        {p.balance !== null && (
          <p className="text-center text-sm text-neutral-600">
            Balance still owed for this term: <span className="font-semibold">{naira(Math.max(p.balance, 0))}</span>
          </p>
        )}
      </article>
    </>
  );
}
