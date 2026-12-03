import { finalizeOnline, validSignature } from "@/lib/paystack";

export const runtime = "nodejs";

/**
 * Paystack calls this when a payment is made. Nothing is trusted until the signature checks out.
 * Always answers 200 for a genuine event (even one we ignore) so Paystack doesn't keep retrying it;
 * answers 500 only when we failed to save, so Paystack tries again.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-paystack-signature"))) return new Response("Invalid signature", { status: 401 });

  let evt: { event?: string; data?: { reference?: string; amount?: number; currency?: string; status?: string } };
  try {
    evt = JSON.parse(raw);
  } catch {
    return new Response("Bad payload", { status: 400 });
  }
  if (evt.event !== "charge.success") return new Response("ignored", { status: 200 });
  const d = evt.data;
  if (!d?.reference || typeof d.amount !== "number" || d.status !== "success") return new Response("ignored", { status: 200 });

  try {
    const r = await finalizeOnline(d.reference, d.amount, d.currency ?? "", evt);
    return new Response(r.result, { status: 200 });
  } catch (e) {
    console.error("paystack webhook failed", e);
    return new Response("error", { status: 500 });
  }
}
