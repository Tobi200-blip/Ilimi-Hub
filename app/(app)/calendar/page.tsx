import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import Progress from "@/components/Progress";
import { btnPrimary, btnSecondary, btnSmall, card, hero, input, label } from "@/lib/ui";
import { addDays, lagosToday, prettyDate, weekday } from "@/lib/dates";
import { isWeekday, loadCalendar, schoolDays, type CalendarDay } from "@/lib/calendar";
import { addCalendarDays, addPublicHolidays, removeCalendarDay } from "./actions";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const KIND_LABEL = { holiday: "Public holiday", closure: "School closed", event: "Event" } as const;
const KIND_STYLE = {
  holiday: "bg-red-50 text-red-700",
  closure: "bg-amber-50 text-amber-800",
  event: "bg-brand-50 text-brand-700",
} as const;

function monthBounds(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const first = `${ym}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { y, m, first, last };
}
const shift = (ym: string, by: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "teacher");
  const canEdit = user.role !== "teacher";
  const askedMonth = first((await searchParams).m);

  const data = await withTenant(user.schoolId, async (c) => {
    const today = lagosToday();
    const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(askedMonth) ? askedMonth : today.slice(0, 7);
    const { first: from, last: to } = monthBounds(ym);
    const days = await loadCalendar(c, from, to);
    const term = (
      await c.query<{ name: string; session: string; starts_on: string | null; ends_on: string | null }>(
        `select t.name, a.name as session, to_char(t.starts_on, 'YYYY-MM-DD') as starts_on, to_char(t.ends_on, 'YYYY-MM-DD') as ends_on
         from terms t join academic_sessions a on a.id = t.session_id and a.school_id = t.school_id where t.is_current`
      )
    ).rows[0];
    let opened = 0;
    let total = 0;
    if (term?.starts_on && term.ends_on) {
      total = (await schoolDays(c, term.starts_on, term.ends_on)).length;
      const upTo = today < term.ends_on ? today : term.ends_on;
      opened = (await schoolDays(c, term.starts_on, upTo)).length;
    }
    return { today, ym, from, to, days, term, opened, total };
  });
  const { today, ym, from, to, days, term, opened, total } = data;
  const byDate = new Map<string, CalendarDay>(days.map((d) => [d.on_date, d]));
  const { y, m } = monthBounds(ym);

  // Month grid starting on Monday.
  const lead = (weekday(from) + 6) % 7;
  const cells: (string | null)[] = [...Array(lead).fill(null)];
  for (let d = from; d <= to; d = addDays(d, 1)) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
        <Link href="/attendance/register" className={btnSecondary}>
          Attendance register
        </Link>
      </div>

      <section className={`${hero} space-y-3`} aria-label="Term progress">
        {term ? (
          term.starts_on && term.ends_on ? (
            <>
              <p className="text-sm font-medium text-white/85">
                {term.name}, {term.session}
              </p>
              <p className="flex flex-wrap items-end gap-x-2">
                <span className="text-4xl font-semibold leading-tight">{opened}</span>
                <span className="pb-1 text-sm text-white/85">of {total} school days so far</span>
              </p>
              <Progress onDark percent={total > 0 ? (opened / total) * 100 : 0} label="Term progress" />
              <p className="text-xs text-white/85">
                {prettyDate(term.starts_on)} to {prettyDate(term.ends_on)} · Mon to Fri, not counting holidays and closures
              </p>
            </>
          ) : (
            <p className="text-sm">
              Set the start and end dates of {term.name} under Setup to see how many school days have passed.
            </p>
          )
        ) : (
          <p className="text-sm">There is no current term yet. Set one under Setup.</p>
        )}
      </section>

      <section className={`${card} space-y-3`} aria-label="Month">
        <div className="flex items-center justify-between">
          <Link href={`/calendar?m=${shift(ym, -1)}`} className={btnSmall} aria-label="Previous month">
            ‹
          </Link>
          <h2 className="text-base font-semibold">
            {MONTHS[m - 1]} {y}
          </h2>
          <Link href={`/calendar?m=${shift(ym, 1)}`} className={btnSmall} aria-label="Next month">
            ›
          </Link>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs" role="grid">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <div key={d} className="py-1 font-medium text-neutral-500">
              {d}
            </div>
          ))}
          {cells.map((d, i) => {
            if (!d) return <div key={i} />;
            const e = byDate.get(d);
            const weekend = !isWeekday(d);
            const tone = e ? KIND_STYLE[e.kind] : weekend ? "bg-neutral-50 text-neutral-400" : "bg-white text-neutral-900";
            return (
              <div
                key={d}
                title={e ? `${e.label} (${KIND_LABEL[e.kind]})` : undefined}
                className={`rounded-md border py-2 text-sm font-medium ${tone} ${d === today ? "border-brand-700 ring-1 ring-brand-700" : "border-neutral-100"}`}
              >
                {Number(d.slice(8))}
              </div>
            );
          })}
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
          <span>
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-red-200" />
            Public holiday
          </span>
          <span>
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-200" />
            School closed
          </span>
          <span>
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-brand-100" />
            Event
          </span>
        </p>
      </section>

      <section className={`${card} space-y-2`} aria-label="This month">
        <h2 className="text-base font-semibold">In {MONTHS[m - 1]}</h2>
        {days.length === 0 ? (
          <p className="text-sm text-neutral-500">Nothing on the calendar this month.</p>
        ) : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {days.map((d) => (
              <li key={d.on_date} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{d.label}</p>
                  <p className="text-xs text-neutral-500">
                    {prettyDate(d.on_date)} · {KIND_LABEL[d.kind]}
                  </p>
                </div>
                {canEdit && (
                  <ActionForm action={removeCalendarDay} confirm={`Remove ${d.label}?`}>
                    <input type="hidden" name="id" value={d.id} />
                    <button className={btnSmall}>Remove</button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit && (
        <>
          <section className={`${card} space-y-3`}>
            <h2 className="text-base font-semibold">Add to the calendar</h2>
            <ActionForm action={addCalendarDays} resetOnSuccess className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className={label}>
                  From
                  <input type="date" name="from" required defaultValue={from} className={`${input} mt-1`} />
                </label>
                <label className={label}>
                  To (optional)
                  <input type="date" name="to" className={`${input} mt-1`} />
                </label>
              </div>
              <label className={label}>
                Type
                <select name="kind" defaultValue="closure" className={`${input} mt-1`}>
                  <option value="holiday">Public holiday</option>
                  <option value="closure">School closed (break, strike, etc.)</option>
                  <option value="event">Event (school stays open)</option>
                </select>
              </label>
              <label className={label}>
                Name
                <input name="label" required maxLength={100} placeholder="Mid-term break" className={`${input} mt-1`} />
              </label>
              <button className={`${btnPrimary} w-full py-3`}>Add</button>
            </ActionForm>
          </section>

          <section className={`${card} space-y-3`}>
            <div>
              <h2 className="text-base font-semibold">Nigerian public holidays</h2>
              <p className="text-sm text-neutral-500">
                Adds New Year, Good Friday, Easter Monday, Workers&apos; Day, Democracy Day, Independence Day, Christmas and Boxing Day.
                Add Eid, Mawlid and any extra days the government announces yourself, because those dates change.
              </p>
            </div>
            <ActionForm action={addPublicHolidays} className="flex items-end gap-2">
              <label className={`${label} w-28`}>
                Year
                <input name="year" type="number" min={2000} max={2100} defaultValue={y} className={`${input} mt-1`} />
              </label>
              <button className={btnSecondary}>Add holidays</button>
            </ActionForm>
          </section>
        </>
      )}
    </>
  );
}
