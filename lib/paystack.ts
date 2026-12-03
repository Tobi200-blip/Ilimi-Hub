import { createHmac, timingSafeEqual } from "node:crypto";
import { pool, withTenant } from "@/lib/db";
import { naira } from "@/lib/dates";
import { notifyGuardians } from "@/lib/notify";

const BASE = process.env.PAYSTACK_BASE_URL || "https://api.paystack.co";

/** Online payment is switched on only when a Paystack secret key is set. */
export const paystackConfigured = () => !!process.env.PAYSTACK_SECRET_KEY;

const secret = () => {
  const k = process.env.PAYSTACK_SECRET_KEY;
  if (!k) throw new Error("PAYSTACK_SECRET_KEY is not set");
  return k;
};

export const toKobo = (naira: number) => Math.round(naira * 100);

/** Paystack signs the raw request body with HMAC-SHA512 using the secret key and sends it in x-paystack-signature. */
export function validSignature(rawBody: string, signature: string | null): boolean {
  if (!signature || !process.env.PAYSTACK_SECRET_KEY) return false;
  const expected = createHmac("sha512", secret()).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: Record<string, unknown> } | null;
  if (!res.ok || !json?.status || !json.data) throw new Error(`Paystack: ${json?.message ?? res.status}`);
  return json.data;
}

export async function initializeTransaction(p: { email: string; amountKobo: number; reference: string; callbackUrl: string; metadata: Record<string, unknown> }) {
  const d = await call("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({ email: p.email, amount: String(p.amountKobo), currency: "NGN", reference: p.reference, callback_url: p.callbackUrl, metadata: p.metadata }),
  });
  return { url: String(d.authorization_url), reference: String(d.reference) };
}

export async function verifyTransaction(reference: string) {
  const d = await call(`/transaction/verify/${encodeURIComponent(reference)}`);
  return { status: String(d.status), amount: Number(d.amount), currency: String(d.currency), data: d };
}

/**
 * Turns a pending online payment into a receipted one. Called by the webhook and by the page the parent returns to,
 * so whichever comes first wins and the other is a harmless repeat.
 */
export async function finalizeOnline(reference: string, amountKobo: number, currency: string, payload: unknown) {
  const { rows } = await pool.query(
    "select * from confirm_online_payment($1, $2, $3, $4::jsonb)",
    [reference, amountKobo, currency, JSON.stringify(payload ?? null)]
  );
  const r = rows[0] as { result: string; p_school_id: string; p_payment_id: string; p_student_id: string; p_term_id: string; p_amount: string; p_receipt: string } | undefined;
  if (!r) return { result: "unknown_reference" as const };
  if (r.result !== "confirmed") return { result: r.result, receipt: r.p_receipt, paymentId: r.p_payment_id };

  // First confirmation only: record who/what did it, and alert the parents.
  await withTenant(r.p_school_id, async (c) => {
    const st = (await c.query<{ full_name: string }>("select full_name from students where id = $1", [r.p_student_id])).rows[0];
    const term = (await c.query<{ name: string }>("select name from terms where id = $1", [r.p_term_id])).rows[0];
    const bal = (await c.query<{ balance: number }>("select balance::float8 as balance from fee_balances where student_id = $1 and term_id = $2", [r.p_student_id, r.p_term_id])).rows[0];
    const amount = Number(r.p_amount);
    await c.query(
      `insert into audit_log (school_id, actor_id, actor_name, action, entity, entity_id, summary, after)
       values ($1, null, 'Paystack', 'fees.online_payment', 'student', $2, $3, $4)`,
      [r.p_school_id, r.p_student_id, `Online payment of ${naira(amount)} for ${st?.full_name ?? "a student"} (${term?.name ?? "term"}), receipt ${r.p_receipt}`, JSON.stringify({ paymentId: r.p_payment_id, amount, reference, receipt: r.p_receipt })]
    );
    await notifyGuardians(c, {
      schoolId: r.p_school_id,
      items: [
        {
          studentId: r.p_student_id,
          kind: "payment_received",
          title: `Payment received for ${st?.full_name ?? "your child"}`,
          message: `${naira(amount)} received online for ${st?.full_name ?? "your child"} (${term?.name ?? ""}). Receipt ${r.p_receipt}. Balance: ${naira(Math.max(bal?.balance ?? 0, 0))}.`,
        },
      ],
    });
  });
  return { result: "confirmed" as const, receipt: r.p_receipt, paymentId: r.p_payment_id };
}
