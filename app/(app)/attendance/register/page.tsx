import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import { lagosToday, prettyDate } from "@/lib/dates";
import { schoolDays } from "@/lib/calendar";
import PrintButton from "@/components/PrintButton";
import Progress from "@/components/Progress";
import { card, hero, tile } from "@/lib/ui";

type Opt = { id: string; name: string };
type Mark = "present" | "absent" | "late";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CELL: Record<Mark, { t: string; c: string }> = {
  present: { t: "P", c: "text-green-700" },
  absent: { t: "A", c: "bg-red-50 font-bold text-red-700" },
  late: { t: "L", c: "bg-amber-50 font-semibold text-amber-700" },
};
const shift = (ym: string, by: number) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + by, 1)).toISOString().slice(0, 7);

export default async function RegisterReport({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "teacher");
  const isAdmin = user.role !== "teacher";
  const sp = await searchParams;
  const askedClass = first(sp.class);
  const askedMonth = first(sp.m);
  const termView = first(sp.view) === "term";
  const today = lagosToday();

  const data = await withTenant(user.schoolId, async (c) => {
    const classes = (
      await c.query<Opt>(
        isAdmin ? "select id, name from classes order by name" : "select id, name from classes where teacher_id = $1 order by name",
        isAdmin ? [] : [user.userId]
      )
    ).rows;
    const cls = classes.find((x) => UUID_RE.test(askedClass) && x.id === askedClass) ?? classes[0] ?? null;
    const term = (
      await c.query<{ name: string; session: string; starts_on: string | null; ends_on: string | null }>(
        `select t.name, a.name as session, to_char(t.starts_on, 'YYYY-MM-DD') as starts_on, to_char(t.ends_on, 'YYYY-MM-DD') as ends_on
         from terms t join academic_sessions a on a.id = t.session_id and a.school_id = t.school_id where t.is_current`
      )
    ).rows[0];
    const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(askedMonth) ? askedMonth : today.slice(0, 7);
    if (!cls) return { classes, cls, term, ym, from: "", to: "", days: [] as string[], students: [], marks: new Map<string, Mark>(), unmarked: [] as string[] };

    // The range: this month, or the whole term so far. Never beyond today.
    let from = `${ym}-01`;
    let to = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0)).toISOString().slice(0, 10);
    if (termView && term?.starts_on && term.ends_on) {
      from = term.starts_on;
      to = term.ends_on;
    }
    if (to > today) to = today;
    const days = await schoolDays(c, from, to);
    const students = (
      await c.query<{ id: string; full_name: string }>(
        "select id, full_name from students where class_id = $1 and status = 'active' order by full_name",
        [cls.id]
      )
    ).rows;
    const rows = (
      await c.query<{ student_id: string; d: string; status: Mark }>(
        `select a.student_id, to_char(a.date, 'YYYY-MM-DD') as d, a.status
         from student_attendance a join students s on s.id = a.student_id and s.school_id = a.school_id
         where s.class_id = $1 and a.date between $2 and $3`,
        [cls.id, from, to]
      )
    ).rows;
    const marks = new Map(rows.map((r) => [`${r.student_id}|${r.d}`, r.status]));
    const registered = new Set(rows.map((r) => r.d));
    return { classes, cls, term, ym, from, to, days, students, marks, unmarked: days.filter((d) => !registered.has(d)) };
  });
  const { classes, cls, term, ym, from, to, days, students, marks, unmarked } = data;

  const href = (o: { class?: string; m?: string; view?: string }) => {
    const p = new URLSearchParams();
    p.set("class", o.class ?? cls?.id ?? "");
    if ((o.view ?? (termView ? "term" : "")) === "term") p.set("view", "term");
    else p.set("m", o.m ?? ym);
    return `/attendance/register?${p.toString()}`;
  };

  // Per-student totals. Percentage = present or late, out of the days a register was actually taken.
  const registeredDays = days.filter((d) => !unmarked.includes(d));
  const stats = students.map((s) => {
    let p = 0, a = 0, l = 0;
    for (const d of registeredDays) {
      const m = marks.get(`${s.id}|${d}`);
      if (m === "present") p++;
      else if (m === "absent") a++;
      else if (m === "late") l++;
    }
    const counted = p + a + l;
    return { ...s, p, a, l, pct: counted > 0 ? Math.round(((p + l) / counted) * 100) : null };
  });
  const withPct = stats.filter((s) => s.pct !== null);
  const classPct = withPct.length ? Math.round(withPct.reduce((x, s) => x + (s.pct as number), 0) / withPct.length) : null;
  const heading = termView && term ? `${term.name}, ${term.session}` : `${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h1 className="text-2xl font-semibold tracking-tight">Attendance register</h1>
        <PrintButton />
      </div>

      {!cls ? (
        <div className={`${card} text-sm text-neutral-600`}>{isAdmin ? "No classes yet. Add them under Setup." : "You are not the form teacher of any class."}</div>
      ) : (
        <>
          <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 print:hidden" aria-label="Classes">
            {classes.map((x) => (
              <Link
                key={x.id}
                href={href({ class: x.id })}
                aria-current={x.id === cls.id ? "page" : undefined}
                className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium ${x.id === cls.id ? "bg-brand-700 text-white" : "border border-neutral-200 bg-white hover:bg-neutral-100"}`}
              >
                {x.name}
              </Link>
            ))}
          </nav>

          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div className="flex gap-2 text-sm">
              <Link href={href({ view: "month" })} className={`rounded-full px-3 py-1 font-medium ${!termView ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white"}`}>
                Month
              </Link>
              <Link href={href({ view: "term" })} className={`rounded-full px-3 py-1 font-medium ${termView ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white"}`}>
                Whole term
              </Link>
            </div>
            {!termView && (
              <div className="flex items-center gap-2 text-sm">
                <Link href={href({ m: shift(ym, -1) })} className="rounded-md border border-neutral-200 bg-white px-3 py-1" aria-label="Previous month">
                  ‹
                </Link>
                <span className="font-medium">{heading}</span>
                <Link href={href({ m: shift(ym, 1) })} className="rounded-md border border-neutral-200 bg-white px-3 py-1" aria-label="Next month">
                  ›
                </Link>
              </div>
            )}
          </div>
          {termView && !term?.starts_on && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 print:hidden">Set the current term&apos;s start and end dates under Setup to see the whole term.</p>
          )}

          <section className={`${hero} space-y-3 print:bg-white print:text-black print:shadow-none`} aria-label="Class summary">
            <p className="text-sm font-medium text-white/85 print:text-black">
              {cls.name} · {heading}
            </p>
            <p className="flex flex-wrap items-end gap-x-2">
              <span className="text-4xl font-semibold leading-tight">{classPct === null ? "—" : `${classPct}%`}</span>
              <span className="pb-1 text-sm text-white/85 print:text-black">average attendance</span>
            </p>
            <Progress onDark percent={classPct ?? 0} label="Class attendance" />
            <p className="text-xs text-white/85 print:text-black">
              School opened {days.length} {days.length === 1 ? "day" : "days"} · register taken on {registeredDays.length}
              {days.length > 0 ? ` · ${prettyDate(days[0])} to ${prettyDate(days[days.length - 1])}` : ""}
            </p>
          </section>

          {unmarked.length > 0 && (
            <div role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              No register was taken on {unmarked.length} school {unmarked.length === 1 ? "day" : "days"}
              {unmarked.length <= 6 ? `: ${unmarked.map(prettyDate).join(", ")}` : ""}. Those days are left out of the percentages, so nobody is marked absent for a day nobody took the register.
            </div>
          )}

          {students.length === 0 ? (
            <div className={`${card} text-sm text-neutral-600`}>No active students in this class.</div>
          ) : termView ? (
            <section className={`${card} space-y-2`}>
              <table className="w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr className="text-left text-xs text-neutral-500">
                    <th className="py-2 pr-2 font-medium">Student</th>
                    <th className="px-1 py-2 text-center font-medium">Present</th>
                    <th className="px-1 py-2 text-center font-medium">Absent</th>
                    <th className="px-1 py-2 text-center font-medium">Late</th>
                    <th className="pl-1 py-2 text-center font-medium">%</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.map((s) => (
                    <tr key={s.id}>
                      <th scope="row" className="border-t border-neutral-100 py-2 pr-2 text-left font-bold text-neutral-900">{s.full_name}</th>
                      <td className="border-t border-neutral-100 px-1 text-center">{s.p + s.l}</td>
                      <td className="border-t border-neutral-100 px-1 text-center">{s.a}</td>
                      <td className="border-t border-neutral-100 px-1 text-center">{s.l}</td>
                      <td className={`border-t border-neutral-100 pl-1 text-center font-semibold ${s.pct !== null && s.pct < 75 ? "text-red-700" : "text-brand-700"}`}>{s.pct === null ? "—" : `${s.pct}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-neutral-500">Present includes late. Late is counted as attended.</p>
            </section>
          ) : (
            <section className={`${card} space-y-2`}>
              <div className="-mx-4 overflow-x-auto px-4">
                <table className="border-separate border-spacing-0 text-xs">
                  <thead>
                    <tr className="text-neutral-500">
                      <th className="sticky left-0 z-10 min-w-[8rem] bg-white py-2 pr-2 text-left text-sm font-medium">Student</th>
                      {days.map((d) => (
                        <th key={d} className={`px-1 py-2 text-center font-medium ${unmarked.includes(d) ? "text-neutral-300" : ""}`}>
                          {Number(d.slice(8))}
                          <span className="block font-normal">{new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" })}</span>
                        </th>
                      ))}
                      <th className="px-2 py-2 text-center font-medium">P</th>
                      <th className="px-2 py-2 text-center font-medium">A</th>
                      <th className="px-2 py-2 text-center font-medium">%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.map((s) => (
                      <tr key={s.id}>
                        <th scope="row" className="sticky left-0 z-10 max-w-[10rem] truncate border-t border-neutral-100 bg-white py-1.5 pr-2 text-left text-sm font-bold text-neutral-900">{s.full_name}</th>
                        {days.map((d) => {
                          const m = marks.get(`${s.id}|${d}`);
                          return (
                            <td key={d} className={`min-w-[1.6rem] border-t border-neutral-100 px-1 py-1.5 text-center ${m ? CELL[m].c : "text-neutral-300"}`}>
                              {m ? CELL[m].t : "·"}
                            </td>
                          );
                        })}
                        <td className="border-t border-neutral-100 px-2 text-center font-medium">{s.p + s.l}</td>
                        <td className="border-t border-neutral-100 px-2 text-center font-medium">{s.a}</td>
                        <td className={`border-t border-neutral-100 px-2 text-center font-semibold ${s.pct !== null && s.pct < 75 ? "text-red-700" : "text-brand-700"}`}>{s.pct === null ? "—" : `${s.pct}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-neutral-500">P present · A absent · L late (counted as present) · · not marked</p>
            </section>
          )}

          <div className="grid grid-cols-2 gap-3 print:hidden">
            <div className={`${tile} space-y-1`}>
              <p className="text-xs text-neutral-500">Below 75%</p>
              <p className="text-lg font-semibold text-red-700">{stats.filter((s) => s.pct !== null && s.pct < 75).length}</p>
              <p className="text-xs text-neutral-500">students</p>
            </div>
            <div className={`${tile} space-y-1`}>
              <p className="text-xs text-neutral-500">Range</p>
              <p className="text-sm font-semibold">{from && to ? `${prettyDate(from)} – ${prettyDate(to)}` : "—"}</p>
            </div>
          </div>
        </>
      )}
    </>
  );
}
