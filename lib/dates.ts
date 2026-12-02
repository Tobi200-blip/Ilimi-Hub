// Schools are in Nigeria, so "today" means today in Lagos, not in the server's (UTC) timezone.
const TZ = "Africa/Lagos";

/** Today's date in Lagos as YYYY-MM-DD. */
export function lagosToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: TZ });
}

/** Adds (or subtracts) days from a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** "Wed 2 Dec" */
export function prettyDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** "₦12,500.00" */
export function naira(amount: number | string): string {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(Number(amount));
}

/** "2 Dec, 08:15" in Lagos time */
export function prettyTime(d: Date | string): string {
  return new Date(d).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });
}
