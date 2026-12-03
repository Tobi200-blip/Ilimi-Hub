import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import PaymentForm from "@/components/PaymentForm";
import PayOnlineForm from "@/components/PayOnlineForm";
import { paystackConfigured } from "@/lib/paystack";
import { badge, btnDanger, btnPrimary, btnSecondary, card, input, label } from "@/lib/ui";
import { naira } from "@/lib/dates";
import { METHOD_LABEL, money } from "@/lib/fees";
import { loadTerms } from "@/lib/results";
import { addAdjustment, reversePayment, voidAdjustment } from "../actions";

type Pay = { id: string; amount: string; method: string | null; status: string; receipt_no: string | null; manual_ref: string | null; note: string | null; when: string; reverse_reason: string | null };
type Adj = { id: string; kind: string; amount: string; reason: string; voided: boolean; void_reason: string | null };

export default async function StudentFeesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "parent");
  const isAdmin = user.role !== "parent";
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const askedTerm = first((await searchParams).term);

  const data = await withTenant(user.schoolId, async (c) => {
    if (!isAdmin) {
      const g = await c.query("select 1 from student_guardians where student_id = $1 and parent_id = $2", [id, user.userId]);
      if (g.rowCount === 0) return null;
    }
    const student = (
      await c.query<{ id: string; full_name: string; admission_no: string; class_name: string | null; status: string }>(
        `select s.id, s.full_name, s.admission_no, cl.name as class_name, s.status
         from students s left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id where s.id = $1`,
        [id]
      )
    ).rows[0];
    if (!student) return null;
    const terms = await loadTerms(c);
    const term = terms.find((t) => UUID_RE.test(askedTerm) && t.id === askedTerm) ?? terms.find((t) => t.is_current) ?? terms[0];
    if (!term) return { student, terms, term: null };

    const bal = (
      await c.query<{ charged: number; surcharges: number; discounts: number; paid: number; balance: number }>(
        "select charged::float8, surcharges::float8, discounts::float8, paid::float8, balance::float8 from fee_balances where student_id = $1 and term_id = $2",
        [id, term.id]
      )
    ).rows[0] ?? { charged: 0, surcharges: 0, discounts: 0, paid: 0, balance: 0 };
    const items = (
      await c.query<{ id: string; name: string; amount: string }>(
        `select f.id, f.name, f.amount::text from fee_items f
         where f.term_id = $1 and (f.class_id is null or f.class_id = (select class_id from students where id = $2)) order by f.name`,
        [term.id, id]
      )
    ).rows;
    const adjustments = (
      await c.query<Adj>(
        `select id, kind, amount::text, reason, (voided_at is not null) as voided, void_reason
         from fee_adjustments where student_id = $1 and term_id = $2 ${isAdmin ? "" : "and voided_at is null"} order by created_at`,
        [id, term.id]
      )
    ).rows;
    const payments = (
      await c.query<Pay>(
        `select id, amount::text, method, status, receipt_no, manual_ref, note,
                to_char(paid_at at time zone 'Africa/Lagos', 'DD Mon YYYY, HH24:MI') as when,
                ${isAdmin ? "reverse_reason" : "null::text as reverse_reason"}
         from payments where student_id = $1 and term_id = $2 and status in ('success', 'refunded') order by paid_at`,
        [id, term.id]
      )
    ).rows;
    const plan = (
      await c.query<{ label: string; percent: string; due: string; due_pretty: string; passed: boolean }>(
        `select label, percent::text, due_on::text as due, to_char(due_on, 'DD Mon YYYY') as due_pretty,
                due_on <= (now() at time zone 'Africa/Lagos')::date as passed
         from fee_installments where term_id = $1 order by seq`,
        [term.id]
      )
    ).rows;
    const earlier = (
      await c.query<{ owed: number }>(
        "select coalesce(sum(balance) filter (where balance > 0), 0)::float8 as owed from fee_balances where student_id = $1 and term_id <> $2",
        [id, term.id]
      )
    ).rows[0].owed;
    return { student, terms, term, bal, items, adjustments, payments, earlier, plan };
  });
  if (!data) notFound();
  const { student, terms, term } = data;

  if (!term || !("bal" in data)) {
    return (
      <>
        <h1 className="text-xl font-semibold">{student.full_name}</h1>
        <div className={`${card} text-sm text-neutral-600`}>No term has been set up yet.</div>
      </>
    );
  }
  const { bal, items, adjustments, payments, earlier, plan } = data;
  // Each part is "paid" once the money paid so far reaches the total due up to and including that part.
  const net = money(bal.charged + bal.surcharges - bal.discounts);
  const schedule = plan.map((p, i) => {
    const cum = plan.slice(0, i + 1).reduce((a, x) => a + Number(x.percent), 0);
    const upTo = Math.round(((net * Math.min(cum, 100)) / 100) * 100) / 100;
    const status = bal.paid + 0.004 >= upTo ? "paid" : p.passed ? "overdue" : "upcoming";
    return { ...p, upTo, status };
  });
  const backHref = isAdmin ? "/fees" : "/fees";

  return (
    <>
      <div>
        <Link href={backHref} className="text-sm text-neutral-500 underline">
          ← Fees
        </Link>
        <h1 className="mt-1 text-xl font-semibold">{student.full_name}</h1>
        <p className="text-sm text-neutral-500">
          {student.class_name ?? "No class"} · {student.admission_no} · {term.name}, {term.session}
        </p>
      </div>

      {terms.length > 1 && (
        <form method="get" className="flex flex-wrap items-end gap-2">
          <select name="term" defaultValue={term.id} aria-label="Term" className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}, {t.session}
              </option>
            ))}
          </select>
          <button className={btnSecondary}>Show</button>
        </form>
      )}

      <section className={`${card} space-y-3`} aria-label="Balance">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-neutral-50 p-3">
            <p className="text-xs text-neutral-500">To pay</p>
            <p className="font-semibold">{naira(money(bal.charged + bal.surcharges - bal.discounts))}</p>
          </div>
          <div className="rounded-lg bg-green-50 p-3">
            <p className="text-xs text-green-800">Paid</p>
            <p className="font-semibold text-green-700">{naira(bal.paid)}</p>
          </div>
          <div className={`rounded-lg p-3 ${bal.balance > 0 ? "bg-red-50" : "bg-green-50"}`}>
            <p className={`text-xs ${bal.balance > 0 ? "text-red-800" : "text-green-800"}`}>Balance</p>
            <p className={`font-semibold ${bal.balance > 0 ? "text-red-700" : "text-green-700"}`}>{naira(bal.balance)}</p>
          </div>
        </div>
        {earlier > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Also owing {naira(earlier)} from earlier terms.</p>}
        {!isAdmin && bal.balance > 0 &&
          (paystackConfigured() ? (
            <PayOnlineForm studentId={student.id} termId={term.id} balance={bal.balance} />
          ) : (
            <p className="text-sm text-neutral-600">To pay, please see the school office. Online payment is coming soon.</p>
          ))}
      </section>

      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold">What this covers</h2>
        {items.length === 0 && adjustments.length === 0 ? (
          <p className="text-sm text-neutral-500">No fees have been set for this term yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {items.map((i) => (
              <li key={i.id} className="flex justify-between py-1.5">
                <span>{i.name}</span>
                <span>{naira(i.amount)}</span>
              </li>
            ))}
            {adjustments.map((a) => (
              <li key={a.id} className={`space-y-1 py-1.5 ${a.voided ? "text-neutral-400 line-through" : ""}`}>
                <div className="flex justify-between gap-3">
                  <span>
                    {a.kind === "discount" ? "Discount" : "Extra charge"}: {a.reason}
                    {a.voided && <span className="ml-2 no-underline">(cancelled)</span>}
                  </span>
                  <span className={a.kind === "discount" ? "text-green-700" : ""}>
                    {a.kind === "discount" ? "−" : "+"}
                    {naira(a.amount)}
                  </span>
                </div>
                {isAdmin && !a.voided && (
                  <ActionForm action={voidAdjustment} confirm="Cancel this adjustment? The balance will change." className="flex flex-wrap gap-2 no-underline">
                    <input type="hidden" name="id" value={a.id} />
                    <input name="reason" required minLength={3} maxLength={200} placeholder="Reason for cancelling" aria-label="Reason for cancelling" className={`${input} max-w-xs`} />
                    <button className={btnDanger}>Cancel</button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {schedule.length > 0 && net > 0 && (
        <section className={`${card} space-y-2`}>
          <h2 className="font-semibold">Payment plan</h2>
          <ul className="divide-y divide-neutral-100 text-sm">
            {schedule.map((p) => (
              <li key={p.label + p.due} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block font-medium">
                    {p.label} · {Number(p.percent)}%
                  </span>
                  <span className="text-xs text-neutral-500">
                    Due {p.due_pretty} · paid {naira(Math.min(bal.paid, p.upTo))} of {naira(p.upTo)} by then
                  </span>
                </span>
                <span className={`${badge} shrink-0 ${p.status === "paid" ? "bg-green-50 text-green-700" : p.status === "overdue" ? "bg-red-50 text-red-700" : ""}`}>
                  {p.status === "paid" ? "Paid" : p.status === "overdue" ? "Overdue" : "Upcoming"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold">Payments</h2>
        {payments.length === 0 ? (
          <p className="text-sm text-neutral-500">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {payments.map((p) => (
              <li key={p.id} className="space-y-2 py-2">
                <div className="flex items-start justify-between gap-3">
                  <div className={p.status === "refunded" ? "text-neutral-400 line-through" : ""}>
                    <p className="font-medium">{naira(p.amount)}</p>
                    <p className="text-xs text-neutral-500">
                      {p.when} · {METHOD_LABEL[p.method ?? ""] ?? p.method}
                      {p.manual_ref ? ` · ref ${p.manual_ref}` : ""}
                    </p>
                    {p.note && <p className="text-xs text-neutral-500">{p.note}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {p.status === "refunded" && <span className={`${badge} bg-red-50 text-red-700`}>Reversed</span>}
                    {p.receipt_no && (
                      <Link href={`/fees/receipt/${p.id}`} className="text-xs underline">
                        Receipt {p.receipt_no}
                      </Link>
                    )}
                  </div>
                </div>
                {p.status === "refunded" && p.reverse_reason && <p className="text-xs text-neutral-500">Reason: {p.reverse_reason}</p>}
                {isAdmin && p.status === "success" && (
                  <ActionForm action={reversePayment} confirm="Reverse this payment? The balance will go back up." className="flex flex-wrap gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <input name="reason" required minLength={3} maxLength={200} placeholder="Reason for reversing" aria-label="Reason for reversing" className={`${input} max-w-xs`} />
                    <button className={btnDanger}>Reverse</button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {isAdmin && student.status === "active" && (
        <>
          <section className={`${card} space-y-3`}>
            <h2 className="font-semibold">Record a payment</h2>
            {bal.charged + bal.surcharges - bal.discounts <= 0 ? (
              <p className="text-sm text-neutral-500">
                No fees are set for this student this term.{" "}
                <Link href={`/fees/setup?term=${term.id}`} className="underline">
                  Set fees
                </Link>
              </p>
            ) : bal.balance <= 0 ? (
              <p className="text-sm text-green-700">Fully paid for this term.</p>
            ) : (
              <PaymentForm key={payments.filter((p) => p.status === "refunded").length + adjustments.filter((a) => a.voided).length} studentId={student.id} termId={term.id} studentName={student.full_name} balance={bal.balance} />
            )}
          </section>

          <section className={`${card} space-y-3`}>
            <h2 className="font-semibold">Discount or extra charge</h2>
            <ActionForm action={addAdjustment} resetOnSuccess className="space-y-3">
              <input type="hidden" name="student_id" value={student.id} />
              <input type="hidden" name="term_id" value={term.id} />
              <div className="grid gap-3 sm:grid-cols-3">
                <label className={label}>
                  Type
                  <select name="kind" defaultValue="discount" className={`${input} mt-1`}>
                    <option value="discount">Discount or scholarship</option>
                    <option value="surcharge">Extra charge</option>
                  </select>
                </label>
                <label className={label}>
                  Amount (₦)
                  <input name="amount" inputMode="decimal" className={`${input} mt-1`} />
                </label>
                <label className={label}>
                  Reason
                  <input name="reason" maxLength={200} placeholder="Sibling discount" className={`${input} mt-1`} />
                </label>
              </div>
              <button className={btnPrimary}>Add</button>
            </ActionForm>
          </section>
        </>
      )}
    </>
  );
}
