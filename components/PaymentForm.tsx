"use client";
import ActionForm from "@/components/ActionForm";
import { btnPrimary, input, label } from "@/lib/ui";
import { naira } from "@/lib/dates";
import { parseMoney } from "@/lib/fees";
import { recordPayment } from "@/app/(app)/fees/student/actions";

// Record a cash or transfer payment. A review box shows exactly what will be recorded before it is saved.
export default function PaymentForm({ studentId, termId, studentName, balance }: { studentId: string; termId: string; studentName: string; balance: number }) {
  return (
    <ActionForm
      action={recordPayment}
      resetOnSuccess
      className="space-y-3"
      review={(fd) => {
        const amount = parseMoney(String(fd.get("amount") ?? ""));
        if (!(amount > 0)) return null; // let the server explain what's wrong
        const method = fd.get("method") === "transfer" ? "Bank transfer" : "Cash";
        const left = Math.round((balance - amount) * 100) / 100;
        return {
          title: "Record this payment?",
          confirmLabel: "Yes, record it",
          body: (
            <div className="space-y-2">
              <p>
                <span className="font-semibold">{naira(amount)}</span> by {method} for <span className="font-semibold">{studentName}</span>.
              </p>
              <p>{left > 0 ? `${naira(left)} will still be owed.` : left === 0 ? "This clears the balance for the term." : `That is more than the ${naira(balance)} owed.`}</p>
              <p className="text-neutral-600">A receipt is issued and parents with a login are alerted. A mistake can be reversed afterwards, but it stays on record.</p>
            </div>
          ),
        };
      }}
    >
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="term_id" value={termId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Amount (₦)
          <input name="amount" inputMode="decimal" placeholder={String(balance > 0 ? balance : "")} className={`${input} mt-1`} />
        </label>
        <label className={label}>
          Paid by
          <select name="method" defaultValue="cash" className={`${input} mt-1`}>
            <option value="cash">Cash</option>
            <option value="transfer">Bank transfer</option>
          </select>
        </label>
        <label className={label}>
          Bank reference (optional)
          <input name="manual_ref" maxLength={60} className={`${input} mt-1`} />
        </label>
        <label className={label}>
          Note (optional)
          <input name="note" maxLength={200} className={`${input} mt-1`} />
        </label>
      </div>
      <button className={btnPrimary}>Review and record</button>
    </ActionForm>
  );
}
