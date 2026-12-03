import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first } from "@/lib/form";
import { finalizeOnline, paystackConfigured, verifyTransaction } from "@/lib/paystack";
import { naira } from "@/lib/dates";
import { btnPrimary, card } from "@/lib/ui";

type Row = { id: string; status: string; amount: string; receipt_no: string | null; student_id: string; term_id: string };

// Where Paystack sends the parent after paying. We ask Paystack directly whether the payment went through,
// so this works even if the webhook is a few seconds late. Confirming twice is harmless.
export default async function PaidPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const user = await requireUser("parent");
  const sp = await searchParams;
  const ref = first(sp.reference) || first(sp.trxref);

  const load = () =>
    withTenant(user.schoolId, async (c) =>
      (
        await c.query<Row>(
          `select p.id, p.status, p.amount::text, p.receipt_no, p.student_id, p.term_id from payments p
           join student_guardians g on g.student_id = p.student_id and g.school_id = p.school_id and g.parent_id = $2
           where p.reference = $1`,
          [ref, user.userId]
        )
      ).rows[0]
    );

  let pay = ref && /^[A-Za-z0-9.=-]{1,64}$/.test(ref) ? await load() : undefined;
  let notCompleted = false;
  if (pay && pay.status === "pending" && paystackConfigured()) {
    try {
      const v = await verifyTransaction(ref);
      if (v.status === "success") {
        await finalizeOnline(ref, v.amount, v.currency, { source: "verify", data: v.data });
        pay = await load();
      } else if (v.status === "failed" || v.status === "abandoned") {
        notCompleted = true;
      }
    } catch (e) {
      console.error("verify failed", e);
    }
  }
  if (pay && notCompleted) {
    return <Result tone="bad" title="Payment not completed" body="No money was taken. You can try again from the fees page." href={`/fees/student/${pay.student_id}`} />;
  }

  if (!pay) return <Result tone="bad" title="We couldn't find that payment" body="If money left your account, it will show up on the fees page shortly. Contact the school if it doesn't." href="/fees" />;
  if (pay.status === "success") {
    return (
      <Result
        tone="good"
        title={`${naira(Number(pay.amount))} received`}
        body={`Thank you. Your receipt number is ${pay.receipt_no}.`}
        href={`/fees/receipt/${pay.id}`}
        cta="View receipt"
      />
    );
  }
  return <Result tone="wait" title="Still confirming your payment" body="This usually takes a few seconds. Refresh this page, or check the fees page in a minute." href={`/fees/student/${pay.student_id}`} cta="Back to fees" />;
}

function Result({ tone, title, body, href, cta = "Back to fees" }: { tone: "good" | "bad" | "wait"; title: string; body: string; href: string; cta?: string }) {
  const color = tone === "good" ? "text-green-700" : tone === "bad" ? "text-red-700" : "text-amber-700";
  return (
    <div className={`${card} space-y-3 text-center`}>
      <h1 className={`text-xl font-semibold ${color}`}>{title}</h1>
      <p className="text-sm text-neutral-600">{body}</p>
      <Link href={href} className={btnPrimary}>
        {cta}
      </Link>
      {tone === "good" && (
        <p>
          <Link href="/fees" className="text-sm text-neutral-500 underline">
            All fees
          </Link>
        </p>
      )}
    </div>
  );
}
