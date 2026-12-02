import Link from "next/link";
import { requireUser } from "@/lib/session";
import InstallPrompt from "@/components/InstallPrompt";
import { withTenant } from "@/lib/db";
import { addDays, lagosToday, naira, weekday } from "@/lib/dates";
import { badge, btnSecondary, card } from "@/lib/ui";

type ClassRow = { id: string; name: string; total: number; marked: number };
type Child = { id: string; full_name: string; class_name: string | null; present: number; absent: number; late: number };

export default async function DashboardPage() {
  const user = await requireUser();
  const today = lagosToday();
  const isAdmin = user.role === "proprietor" || user.role === "admin";
  const isTeacher = user.role === "teacher";
  const isParent = user.role === "parent";

  const data = await withTenant(user.schoolId, async (c) => {
    const term = (
      await c.query<{ term: string; session: string }>(
        `select t.name as term, s.name as session
         from terms t join academic_sessions s on s.id = t.session_id and s.school_id = t.school_id
         where t.is_current`
      )
    ).rows[0];

    // Registers: every class for admins, only the teacher's own classes for teachers.
    let classes: ClassRow[] = [];
    if (isAdmin || isTeacher) {
      classes = (
        await c.query<ClassRow>(
          `select c.id, c.name,
                  (select count(*) from students s where s.class_id = c.id and s.status = 'active')::int as total,
                  (select count(*) from student_attendance a join students s on s.id = a.student_id
                    where s.class_id = c.id and a.date = $1)::int as marked
           from classes c
           where ($2::uuid is null or c.teacher_id = $2)
           order by c.name`,
          [today, isTeacher ? user.userId : null]
        )
      ).rows;
    }

    let totals = { students: 0, present: 0, absent: 0, late: 0 };
    let balance = 0;
    if (isAdmin) {
      const t = await c.query(
        `select (select count(*) from students where status = 'active')::int as students,
                count(*) filter (where status = 'present')::int as present,
                count(*) filter (where status = 'absent')::int as absent,
                count(*) filter (where status = 'late')::int as late
         from student_attendance where date = $1`,
        [today]
      );
      totals = t.rows[0];
      balance = Number((await c.query<{ b: string }>("select wallet_balance() as b")).rows[0].b);
    }

    let children: Child[] = [];
    if (isParent) {
      children = (
        await c.query<Child>(
          `select s.id, s.full_name, cl.name as class_name,
                  coalesce(att.present, 0) as present, coalesce(att.absent, 0) as absent, coalesce(att.late, 0) as late
           from student_guardians g
           join students s on s.id = g.student_id and s.school_id = g.school_id
           left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
           left join lateral (
             select count(*) filter (where status = 'present')::int as present,
                    count(*) filter (where status = 'absent')::int as absent,
                    count(*) filter (where status = 'late')::int as late
             from student_attendance where student_id = s.id and date > $2
           ) att on true
           where g.parent_id = $1
           order by s.full_name`,
          [user.userId, addDays(today, -30)]
        )
      ).rows;
    }

    return { term, classes, totals, balance, children };
  });

  const sessionsMissing = isAdmin && (!data.term || data.classes.length === 0);
  const isSchoolDay = ![0, 6].includes(weekday(today));
  const unmarked = data.classes.filter((c) => c.total > 0 && c.marked === 0);

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold">Welcome, {user.fullName}</h1>
        <p className="text-sm text-neutral-500">
          {data.term ? `${data.term.term}, ${data.term.session}` : "No current term set"}
        </p>
      </div>

      <InstallPrompt />

      {sessionsMissing && (
        <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          Finish setting up your school: add a session and term, then your classes.{" "}
          <Link href="/setup" className="font-medium underline">
            Go to Setup
          </Link>
        </div>
      )}

      {isAdmin && (
        <>
          <section className="grid grid-cols-2 gap-3" aria-label="Today at a glance">
            <div className={card}>
              <p className="text-2xl font-semibold">{data.totals.students}</p>
              <p className="text-sm text-neutral-500">Active students</p>
            </div>
            <div className={card}>
              <p className="text-2xl font-semibold">{data.classes.length}</p>
              <p className="text-sm text-neutral-500">Classes</p>
            </div>
            <div className={card}>
              <p className="text-2xl font-semibold text-green-700">{data.totals.present}</p>
              <p className="text-sm text-neutral-500">Present today</p>
            </div>
            <div className={card}>
              <p className="text-2xl font-semibold text-red-700">
                {data.totals.absent}
                <span className="text-base font-medium text-amber-600"> + {data.totals.late} late</span>
              </p>
              <p className="text-sm text-neutral-500">Absent today</p>
            </div>
          </section>

          {isSchoolDay && unmarked.length > 0 && (
            <section className={`${card} space-y-3`}>
              <h2 className="font-semibold">Registers not taken yet today</h2>
              <ul className="space-y-2">
                {unmarked.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">
                      {c.name} <span className="text-sm text-neutral-500">({c.total} {c.total === 1 ? "student" : "students"})</span>
                    </span>
                    <Link href={`/attendance?class=${c.id}`} className={btnSecondary}>
                      Take register
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Link href="/billing" className={`${card} flex items-center justify-between gap-3 hover:bg-neutral-50`}>
            <span className="text-sm text-neutral-600">Message balance</span>
            <span className="font-semibold">{naira(data.balance)}</span>
          </Link>
        </>
      )}

      {isTeacher && (
        <section className={`${card} space-y-3`}>
          <h2 className="font-semibold">Your classes</h2>
          {data.classes.length === 0 ? (
            <p className="text-sm text-neutral-500">
              You aren&apos;t the form teacher of a class yet. Your admin can assign you under Setup.
            </p>
          ) : (
            <ul className="space-y-2">
              {data.classes.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="text-sm text-neutral-500">{c.total} {c.total === 1 ? "student" : "students"}</span>
                  </span>
                  {c.marked > 0 ? (
                    <span className={`${badge} bg-green-50 text-green-700`}>Register taken</span>
                  ) : (
                    <Link href={`/attendance?class=${c.id}`} className={btnSecondary}>
                      Take register
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {isParent && (
        <section className="space-y-3">
          <h2 className="font-semibold">Your children</h2>
          {data.children.length === 0 ? (
            <div className={`${card} text-sm text-neutral-600`}>
              No child is linked to your account yet. Please ask the school office to link your children.
            </div>
          ) : (
            data.children.map((k) => (
              <div key={k.id} className={`${card} space-y-2`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 truncate font-medium">{k.full_name}</p>
                  {k.class_name && <span className={badge}>{k.class_name}</span>}
                </div>
                <p className="text-xs text-neutral-500">Attendance, last 30 days</p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-green-50 py-2">
                    <p className="text-lg font-semibold text-green-700">{k.present}</p>
                    <p className="text-xs text-green-800">Present</p>
                  </div>
                  <div className="rounded-lg bg-red-50 py-2">
                    <p className="text-lg font-semibold text-red-700">{k.absent}</p>
                    <p className="text-xs text-red-800">Absent</p>
                  </div>
                  <div className="rounded-lg bg-amber-50 py-2">
                    <p className="text-lg font-semibold text-amber-700">{k.late}</p>
                    <p className="text-xs text-amber-800">Late</p>
                  </div>
                </div>
              </div>
            ))
          )}
          <p className="text-sm text-neutral-500">Results and fees will appear here soon.</p>
        </section>
      )}
    </>
  );
}
