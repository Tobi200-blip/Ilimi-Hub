import type { PoolClient } from "pg";

/** The current school's message balance in naira. Run inside withTenant(). */
export async function getBalance(c: PoolClient): Promise<number> {
  const r = await c.query<{ b: string }>("select wallet_balance() as b");
  return Number(r.rows[0].b);
}

export class InsufficientBalance extends Error {
  constructor() {
    super("Not enough message balance");
  }
}

/**
 * Spends naira from the school's message balance and returns the ledger id (keep it to refund later).
 * Throws InsufficientBalance if there isn't enough. Run inside withTenant().
 * Call it in the same transaction that queues the message, so a failure undoes both.
 */
export async function charge(c: PoolClient, amount: number, channel: "sms" | "whatsapp" | "email", note: string) {
  try {
    const r = await c.query<{ id: string }>("select wallet_charge($1, $2, $3) as id", [amount, channel, note]);
    return r.rows[0].id;
  } catch (e) {
    if ((e as Error).message.includes("insufficient_balance")) throw new InsufficientBalance();
    throw e;
  }
}

/** Gives a charge back (for example when a message could not be delivered). Safe to call twice. */
export async function refund(c: PoolClient, chargeId: string, note: string) {
  await c.query("select wallet_refund($1, $2)", [chargeId, note]);
}
