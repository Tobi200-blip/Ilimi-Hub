import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { card } from "@/lib/ui";

export default async function DashboardPage() {
  const user = await requireUser();
  const canManage = user.role === "proprietor" || user.role === "admin";

  const stats = await withTenant(user.schoolId, async (c) => {
    const students = await c.query<{ n: number }>("select count(*)::int as n from students where status = 'active'");
    const classes = await c.query<{ n: number }>("select count(*)::int as n from classes");
    const term = await c.query<{ term: string; session: string }>(
      `select t.name as term, s.name as session
       from terms t join academic_sessions s on s.id = t.session_id and s.school_id = t.school_id
       where t.is_current`
    );
    return { students: students.rows[0].n, classes: classes.rows[0].n, term: term.rows[0] ?? null };
  });

  const setupNeeded = canManage && (!stats.term || stats.classes === 0);

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold">Welcome, {user.fullName}</h1>
        <p className="text-sm text-neutral-500">
          {stats.term ? `${stats.term.term}, ${stats.term.session}` : "No current term set"}
        </p>
      </div>

      {setupNeeded && (
        <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          Finish setting up your school: add a session and term, then your classes.{" "}
          <Link href="/setup" className="font-medium underline">
            Go to Setup
          </Link>
        </div>
      )}

      {user.role !== "parent" && (
        <div className="grid grid-cols-2 gap-3">
          <div className={card}>
            <p className="text-2xl font-semibold">{stats.students}</p>
            <p className="text-sm text-neutral-500">Active students</p>
          </div>
          <div className={card}>
            <p className="text-2xl font-semibold">{stats.classes}</p>
            <p className="text-sm text-neutral-500">Classes</p>
          </div>
        </div>
      )}

      {user.role === "parent" && (
        <div className={`${card} text-sm text-neutral-600`}>
          Your children&apos;s results, attendance and fees will appear here.
        </div>
      )}
    </>
  );
}
