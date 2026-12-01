export type FormState = { error?: string; message?: string; details?: string[] };

/** Reads a trimmed string field from FormData ("" if missing). */
export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True only for a real calendar date written as YYYY-MM-DD. */
export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Earliest date of birth we accept. Nobody enrolled in a school is older than this. */
export const MIN_DOB = "1980-01-01";

/** Today as YYYY-MM-DD (UTC). Used as the latest date of birth. */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** A real date between MIN_DOB and today. */
export function isPlausibleDob(s: string): boolean {
  return isValidDate(s) && s >= MIN_DOB && s <= todayIso();
}

/** Turns a Postgres error into a message that is safe to show. Unknown errors are logged, not shown. */
export function dbError(
  err: unknown,
  messages: { unique?: string; inUse?: string; check?: string } = {}
): string {
  const code = (err as { code?: string })?.code;
  if (code === "23505") return messages.unique ?? "That already exists.";
  if (code === "23503") return messages.inUse ?? "That is linked to other records.";
  if (code === "23514") return messages.check ?? "Some values are not allowed.";
  console.error(err);
  return "Something went wrong. Please try again.";
}

/** Splits a textarea into unique, non-empty lines (case-insensitive de-dupe). */
export function lines(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const v = raw.trim().replace(/\s+/g, " ");
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

export function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}
