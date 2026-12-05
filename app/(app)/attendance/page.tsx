import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { addDays, lagosToday, prettyDate, weekday } from "@/lib/dates";
import { first, isValidDate, UUID_RE } from "@/lib/form";
import RegisterForm from "@/components/RegisterForm";
import { btnSecondary, card, hero, input, label, tile } from "@/lib/ui";
import Progress from "@/components/Progress";

type Opt = { id: string; name: string };
type Overview = {
  pct: number | null;
  marked: number;
  registersToday: number;
  classCount: number;
  byClass: { id: string; name: string; pct: number | null }[];
  attention: { id: string; full_name: string; class_name: string | null; absent: number; late: number }[];
};
type Stu = { id: string; full_name: string; admission_no: string; status: string | null };

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "teacher");
  const isAdmin = user.role !== "teacher";
  const sp = await searchParams;
  const today = lagosToday();

  const askedDate = first(sp.date);
  const date = isAdmin && isValidDate(askedDate) && askedDate <= today && askedDate >= addDays(today, -400) ? askedDate : today;
  const askedClass = first(sp.class);

  const data = await withTenant(user.schoolId, async (c) => {
    const classes = (
      await c.query<Opt>(
        isAdmin
          ? "select id, name from classes order by name"
          : "select cl.id, cl.name from classes cl where cl.teacher_id = $1 or exists (select 1 from class_subjects cs where cs.class_id = cl.id and cs.teacher_id = $1) order by cl.name",
        isAdmin ? [] : [user.userId]
      )
    ).rows;
    const selected = classes.find((x) => UUID_RE.test(askedClass) && x.id === askedClass) ?? classes[0] ?? null;
    if (!selected) return { classes, selected: null, students: [] as Stu[], overview: null as Overview | null };

    const students = (
      await c.query<Stu>(
        `select s.id, s.full_name, s.admission_no, a.status
         from students s left join student_attendance a on a.student_id = s.id and a.date = $2
         where s.class_id = $1 and s.status = 'active'
         order by s.full_name`,
        [selected.id, date]
      )
    ).rows;
    let overview: Overview | null = null;
    if (isAdmin) {
      // Last 30 days, active students only. Late counts as attended.
      const since = addDays(today, -30);
      const tot = (
        await c.query<{ pct: number | null; marked: number }>(
          `select round(100.0 * count(*) filter (where a.status <> 'absent') / nullif(count(*), 0))::float8 as pct, count(*)::int as marked
           from student_attendance a join students s on s.id = a.student_id and s.school_id = a.school_id
           where a.date >= $1 and s.status = 'active'`,
          [since]
        )
      ).rows[0];
      const byClass = (
        await c.query<{ id: string; name: string; pct: number | null }>(
          `select cl.id, cl.name,
                  round(100.0 * count(a.*) filter (where a.status <> 'absent') / nullif(count(a.*), 0))::float8 as pct
           from classes cl
           left join students s on s.class_id = cl.id and s.school_id = cl.school_id and s.status = 'active'
           left join student_attendance a on a.student_id = s.id and a.school_id = s.school_id and a.date >= $1
           group by cl.id, cl.name order by cl.name`,
          [since]
        )
      ).rows;
      const todayReg = (
        await c.query<{ n: number }>(
          `select count(distinct s.class_id)::int as n from student_attendance a
           join students s on s.id = a.student_id and s.school_id = a.school_id where a.date = $1`,
          [today]
        )
      ).rows[0];
      const attention = (
        await c.query<{ id: string; full_name: string; class_name: string | null; absent: number; late: number }>(
          `select s.id, s.full_name, cl.name as class_name,
                  count(*) filter (where a.status = 'absent')::int as absent,
                  count(*) filter (where a.status = 'late')::int as late
           from student_attendance a
           join students s on s.id = a.student_id and s.school_id = a.school_id
           left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
           where a.date >= $1 and s.status = 'active'
           group by s.id, s.full_name, cl.name
           having count(*) filter (where a.status = 'absent') >= 3
           order by absent desc, s.full_name limit 5`,
          [addDays(today, -14)]
        )
      ).rows;
      overview = { pct: tot.pct, marked: tot.marked, registersToday: todayReg.n, classCount: classes.length, byClass, attention };
    }
    return { classes, selected, students, overview };
  });

  if (!data.selected) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Attendance</h1>
        <div className={`${card} text-sm text-neutral-600`}>
          {isAdmin ? (
            <>
              Add your classes first on the{" "}
              <Link href="/setup" className="underline">
                Setup
              </Link>{" "}
              page.
            </>
          ) : (
            "You haven't been assigned to any classes yet. Ask your admin to assign you under Setup, then Teachers."
          )}
        </div>
      </>
    );
  }

  const { classes, selected, students, overview } = data;
  const taken = students.some((s) => s.status);
  const present = students.filter((x) => x.status === "present").length;
  const absentN = students.filter((x) => x.status === "absent").length;
  const lateN = students.filter((x) => x.status === "late").length;
  const heroPct = taken && students.length > 0 ? Math.round(((present + lateN) / students.length) * 100) : 0;
  const isWeekend = [0, 6].includes(weekday(date));

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Attendance</h1>
        <p className="text-sm text-neutral-500">
          {prettyDate(date)}
          {date === today ? " (today)" : ""}
        </p>
      </div>

      {classes.length > 1 && (
        <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1" aria-label="Classes">
          {classes.map((c) => (
            <Link
              key={c.id}
              href={`/attendance?class=${c.id}${date !== today ? `&date=${date}` : ""}`}
              aria-current={c.id === selected.id ? "page" : undefined}
              className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium ${
                c.id === selected.id ? "bg-brand-700 text-white" : "border border-neutral-200 bg-white hover:bg-neutral-100"
              }`}
            >
              {c.name}
            </Link>
          ))}
        </nav>
      )}

      {isAdmin && (
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="class" value={selected.id} />
          <label className={label}>
            Date
            <input type="date" name="date" defaultValue={date} max={today} className={`${input} mt-1`} />
          </label>
          <button className={btnSecondary}>Go</button>
        </form>
      )}

      {isWeekend && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">This date is a weekend.</div>
      )}

      <section className={`${hero} space-y-3`} aria-label="Register summary">
        <p className="text-sm font-medium text-white/85">
          {selected.name} · {date === today ? "today" : prettyDate(date)}
        </p>
        {taken ? (
          <>
            <p className="flex flex-wrap items-end gap-x-2">
              <span className="text-4xl font-semibold leading-tight">{present + lateN}</span>
              <span className="pb-1 text-sm text-white/85">of {students.length} present</span>
            </p>
            <Progress onDark percent={heroPct} label="Present" />
            <p className="text-xs text-white/85">
              {heroPct}% present · {absentN} absent · {lateN} late
            </p>
          </>
        ) : (
          <>
            <p className="text-lg font-semibold">Register not taken yet</p>
            <p className="text-xs text-white/85">{students.length} active students. Everyone starts as present; change who is absent or late, then save.</p>
          </>
        )}
      </section>

      <section className={`${card} space-y-4`}>
        <div>
          <h2 className="text-base font-semibold">{selected.name}</h2>
          <p className="text-sm text-neutral-500">
            {students.length} active student{students.length === 1 ? "" : "s"}
            {taken ? " · register already taken, you can change it" : " · everyone starts as present"}
          </p>
        </div>

        {students.length === 0 ? (
          <p className="text-sm text-neutral-500">
            No active students in this class yet. Add them on the{" "}
            <Link href="/students" className="underline">
              Students
            </Link>{" "}
            page.
          </p>
        ) : (
          <RegisterForm
            classId={selected.id}
            className={selected.name}
            date={date}
            dateLabel={date === today ? "today" : prettyDate(date)}
            students={students as { id: string; full_name: string; admission_no: string; status: "present" | "absent" | "late" | null }[]}
          />
        )}
      </section>
      {overview && (
        <>
          <h2 className="pt-2 text-lg font-semibold">School overview</h2>
          <section className="grid grid-cols-2 gap-3" aria-label="School attendance">
            <div className={`${tile} space-y-1`}>
              <p className="text-xs text-neutral-500">Last 30 days</p>
              <p className="text-lg font-semibold text-brand-700">{overview.pct === null ? "No data" : `${overview.pct}%`}</p>
              <p className="text-xs text-neutral-500">present or late</p>
            </div>
            <div className={`${tile} space-y-1`}>
              <p className="text-xs text-neutral-500">Registers today</p>
              <p className={`text-lg font-semibold ${overview.registersToday < overview.classCount ? "text-amber-700" : "text-green-700"}`}>
                {overview.registersToday} of {overview.classCount}
              </p>
              <p className="text-xs text-neutral-500">{overview.classCount - overview.registersToday} not taken</p>
            </div>
          </section>
          <section className={`${card} space-y-2`}>
            <h2 className="text-base font-semibold">By class, last 30 days</h2>
            <ul className="divide-y divide-neutral-100 text-sm">
              {overview.byClass.map((cl) => (
                <li key={cl.id} className="space-y-1.5 py-2">
                  <div className="flex justify-between">
                    <span className="font-medium">{cl.name}</span>
                    <span className="font-semibold text-brand-700">{cl.pct === null ? "—" : `${cl.pct}%`}</span>
                  </div>
                  <Progress percent={cl.pct ?? 0} label={`${cl.name} attendance`} />
                </li>
              ))}
            </ul>
          </section>
          {overview.attention.length > 0 && (
            <section className={`${card} space-y-2`}>
              <h2 className="text-base font-semibold">Needs attention</h2>
              <ul className="divide-y divide-neutral-100 text-sm">
                {overview.attention.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{x.full_name}</span>
                      <span className="text-xs text-neutral-500">{x.class_name ?? "No class"}</span>
                    </span>
                    <span className="shrink-0 text-xs text-red-700">
                      Absent {x.absent} of last 14 days{x.late > 0 ? ` · late ${x.late}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
