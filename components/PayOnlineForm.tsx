"use client";
import ActionForm from "@/components/ActionForm";
import { btnPrimary, input, label } from "@/lib/ui";
import { naira } from "@/lib/dates";
import { parseMoney } from "@/lib/fees";
import { startOnlinePayment } from "@/app/(app)/fees/student/actions";

// A parent pays online. The amount starts at the full balance and can be lowered to pay part of it.
export default function PayOnlineForm({ studentId, termId, balance }: { studentId: string; termId: string; balance: number }) {
  return (
    <ActionForm
      action={startOnlinePayment}
      className="space-y-3"
      review={(fd) => {
        const amount = parseMoney(String(fd.get("amount") ?? ""));
        if (!(amount > 0)) return null;
        return {
          title: "Pay online?",
          confirmLabel: "Continue to payment",
          body: (
            <p>
              You will pay <span className="font-semibold">{naira(amount)}</span> on Paystack&apos;s secure page. {amount < balance ? `${naira(balance - amount)} will still be owed.` : "This clears the balance."}
            </p>
          ),
        };
      }}
    >
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="term_id" value={termId} />
      <label className={label}>
        Amount to pay (₦)
        <input name="amount" inputMode="decimal" defaultValue={String(balance)} className={`${input} mt-1`} />
      </label>
      <button className={btnPrimary}>Pay online</button>
      <p className="text-xs text-neutral-500">Card, bank transfer or USSD. You get a receipt and an alert straight after.</p>
    </ActionForm>
  );
}
