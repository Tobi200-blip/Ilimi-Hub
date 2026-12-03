export const MAX_MONEY = 100_000_000;

/** "12,500" or "₦12500.50" -> 12500.5. NaN when it isn't a clean naira amount with at most 2 decimals. */
export function parseMoney(s: string): number {
  const t = s.replace(/[,\s₦]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}

export const MANUAL_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "transfer", label: "Bank transfer" },
] as const;

export const METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  transfer: "Bank transfer",
  paystack: "Paystack (online)",
  flutterwave: "Flutterwave (online)",
};

/** Rounds to kobo so sums of 2-decimal numbers never show 0.1 + 0.2 style noise. */
export const money = (n: number | string) => Math.round(Number(n) * 100) / 100;
