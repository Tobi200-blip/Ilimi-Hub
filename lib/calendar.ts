import type { PoolClient } from "pg";
import { addDays, weekday } from "@/lib/dates";

export type CalendarKind = "holiday" | "closure" | "event";
export type CalendarDay = { id: string; on_date: string; kind: CalendarKind; label: string };

/** Mon to Fri are the days a school can open. */
export const isWeekday = (date: string) => {
  const w = weekday(date);
  return w >= 1 && w <= 5;
};

/** Every date from..to inclusive, as YYYY-MM-DD. */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 800; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The school's calendar entries between two dates (inclusive). */
export async function loadCalendar(c: PoolClient, from: string, to: string): Promise<CalendarDay[]> {
  const r = await c.query<CalendarDay>(
    `select id, to_char(on_date, 'YYYY-MM-DD') as on_date, kind, label
     from school_calendar_days where on_date between $1 and $2 order by on_date`,
    [from, to]
  );
  return r.rows;
}

/**
 * Days the school was open: Monday to Friday, minus holidays and closures.
 * Events (sports day, PTA meeting) do not close the school.
 */
export async function schoolDays(c: PoolClient, from: string, to: string): Promise<string[]> {
  if (to < from) return [];
  const closed = new Set((await loadCalendar(c, from, to)).filter((d) => d.kind !== "event").map((d) => d.on_date));
  return eachDate(from, to).filter((d) => isWeekday(d) && !closed.has(d));
}

/** Easter Sunday (Gregorian), so Good Friday and Easter Monday can be filled in without a lookup table. */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Public holidays that fall on the same date every year, plus Good Friday and Easter Monday.
 * Islamic holidays (Eid, Mawlid) depend on moon sighting, and the government announces compensation
 * days when a holiday lands on a weekend, so those are always added by hand by the school.
 */
export function nigerianHolidays(year: number): { on_date: string; label: string }[] {
  const easter = easterSunday(year);
  const list = [
    { on_date: `${year}-01-01`, label: "New Year's Day" },
    { on_date: addDays(easter, -2), label: "Good Friday" },
    { on_date: addDays(easter, 1), label: "Easter Monday" },
    { on_date: `${year}-05-01`, label: "Workers' Day" },
    { on_date: `${year}-06-12`, label: "Democracy Day" },
    { on_date: `${year}-10-01`, label: "Independence Day" },
    { on_date: `${year}-12-25`, label: "Christmas Day" },
    { on_date: `${year}-12-26`, label: "Boxing Day" },
  ];
  return list.sort((x, y) => x.on_date.localeCompare(y.on_date));
}
