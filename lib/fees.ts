import { naira } from "@/lib/dates";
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

/** ₦11.2m for millions, full figure below that. Used where a headline number must fit on a phone. */
export const nairaShort = (n: number) => {
  if (n >= 1_000_000) return `₦${(Math.round(n / 100_000) / 10).toLocaleString("en-NG")}m`;
  return `₦${Math.round(n).toLocaleString("en-NG")}`;
};

/** ₦90,000 (no ".00" when the amount is whole). Keeps the kobo when there are any. */
export const nairaClean = (n: number | string) => naira(n).replace(/\.00$/, "");
