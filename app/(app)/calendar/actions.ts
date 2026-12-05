"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { dbError, str, UUID_RE, type FormState } from "@/lib/form";
import { audit } from "@/lib/audit";
import { eachDate, nigerianHolidays } from "@/lib/calendar";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ["holiday", "closure", "event"];

/** Adds one day or a range of days (for example a mid-term break). A date that already has an entry is replaced. */
export async function addCalendarDays(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const from = str(fd, "from");
  const to = str(fd, "to") || from;
  const kind = str(fd, "kind");
  const label = str(fd, "label").slice(0, 100);
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return { error: "Choose a date." };
  if (to < from) return { error: "The end date can't be before the start date." };
  if (!KINDS.includes(kind)) return { error: "Choose a type." };
  if (!label) return { error: "Give it a name, for example Mid-term break." };
  const days = eachDate(from, to);
  if (days.length > 120) return { error: "That range is too long. Add it in smaller parts." };
  try {
    await withTenant(user.schoolId, async (c) => {
      for (const d of days) {
        await c.query(
          `insert into school_calendar_days (school_id, on_date, kind, label) values ($1, $2, $3, $4)
           on conflict (school_id, on_date) do update set kind = excluded.kind, label = excluded.label`,
          [user.schoolId, d, kind, label]
        );
      }
      await audit(c, user, { action: "calendar.add", entity: "school_calendar_days", summary: `Added ${label} (${kind}) ${from}${to !== from ? ` to ${to}` : ""}` });
    });
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/calendar");
  return { message: days.length === 1 ? `${label} added.` : `${label} added for ${days.length} days.` };
}

/** Adds the fixed-date public holidays (and Good Friday / Easter Monday) for a year. Existing entries are kept. */
export async function addPublicHolidays(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const year = Number.parseInt(str(fd, "year"), 10);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { error: "Choose a year." };
  try {
    const added = await withTenant(user.schoolId, async (c) => {
      let n = 0;
      for (const h of nigerianHolidays(year)) {
        const r = await c.query(
          `insert into school_calendar_days (school_id, on_date, kind, label) values ($1, $2, 'holiday', $3)
           on conflict (school_id, on_date) do nothing`,
          [user.schoolId, h.on_date, h.label]
        );
        n += r.rowCount ?? 0;
      }
      await audit(c, user, { action: "calendar.holidays", entity: "school_calendar_days", summary: `Added public holidays for ${year} (${n} new)` });
      return n;
    });
    revalidatePath("/calendar");
    return { message: added === 0 ? `The ${year} public holidays are already on your calendar.` : `Added ${added} public holidays for ${year}. Add Eid and other moon-based holidays yourself when they are announced.` };
  } catch (e) {
    return { error: dbError(e) };
  }
}

export async function removeCalendarDay(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  if (!UUID_RE.test(id)) return { error: "That day wasn't found." };
  try {
    const gone = await withTenant(user.schoolId, async (c) => {
      const r = await c.query<{ label: string; d: string }>(
        `delete from school_calendar_days where id = $1 returning label, to_char(on_date, 'YYYY-MM-DD') as d`,
        [id]
      );
      if (r.rowCount) await audit(c, user, { action: "calendar.remove", entity: "school_calendar_days", entityId: id, summary: `Removed ${r.rows[0].label} (${r.rows[0].d})` });
      return r.rowCount ?? 0;
    });
    if (!gone) return { error: "That day is already gone." };
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/calendar");
  return { message: "Removed." };
}
