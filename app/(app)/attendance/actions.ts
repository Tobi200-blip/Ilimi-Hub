"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { addDays, lagosToday, prettyDate } from "@/lib/dates";
import { audit } from "@/lib/audit";
import { dbError, isValidDate, str, UUID_RE, type FormState } from "@/lib/form";

const STATUSES = ["present", "absent", "late"] as const;
type Status = (typeof STATUSES)[number];

/**
 * Saves one class's register for one day.
 * - Form teachers can take their own class's register for today.
 * - Admins and the proprietor can take any class, and fix past days.
 * Parents with an app login get an in-app alert when a child is newly marked absent or late.
 * Saving the same register again never repeats an alert.
 */
export async function saveAttendance(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin", "teacher");
  const isAdmin = user.role !== "teacher";
  const classId = str(fd, "class_id");
  const date = str(fd, "date");
  const today = lagosToday();

  if (!UUID_RE.test(classId)) return { error: "Class not found." };
  if (!isValidDate(date)) return { error: "Choose a valid date." };
  if (date > today) return { error: "You can't take a register for a future date." };
  if (!isAdmin && date !== today) return { error: "Teachers can only take today's register. Ask an admin to change an earlier day." };
  if (date < addDays(today, -400)) return { error: "That date is too far back." };

  try {
    const result = await withTenant(user.schoolId, async (c) => {
      const cls = await c.query<{ name: string; teacher_id: string | null }>(
        "select name, teacher_id from classes where id = $1",
        [classId]
      );
      const klass = cls.rows[0];
      if (!klass) return { error: "Class not found." };
      if (!isAdmin && klass.teacher_id !== user.userId) return { error: "You can only take the register for your own class." };

      const students = await c.query<{ id: string; full_name: string }>(
        "select id, full_name from students where class_id = $1 and status = 'active' order by full_name",
        [classId]
      );
      if (students.rows.length === 0) return { error: "This class has no active students." };

      const ids: string[] = [];
      const statuses: Status[] = [];
      for (const s of students.rows) {
        const v = str(fd, `s_${s.id}`) as Status;
        if (!STATUSES.includes(v)) return { error: "Mark every student as present, absent or late." };
        ids.push(s.id);
        statuses.push(v);
      }

      const before = await c.query<{ student_id: string; status: Status }>(
        "select student_id, status from student_attendance where date = $1 and student_id = any($2::uuid[])",
        [date, ids]
      );
      const was = new Map(before.rows.map((r) => [r.student_id, r.status]));

      await c.query(
        `insert into student_attendance (school_id, student_id, date, status, marked_by)
         select $1, x.id, $2, x.status, $3 from unnest($4::uuid[], $5::text[]) as x(id, status)
         on conflict (student_id, date) do update
           set status = excluded.status, marked_by = excluded.marked_by, marked_at = now()`,
        [user.schoolId, date, user.userId, ids, statuses]
      );

      // Changing a mark that was already saved is a correction, and parents may already have been alerted: log it.
      const edits = students.rows
        .map((s, i) => ({ name: s.full_name, from: was.get(s.id), to: statuses[i] }))
        .filter((x) => x.from && x.from !== x.to);
      if (edits.length > 0) {
        await audit(c, user, {
          action: "attendance.change",
          entity: "class",
          entityId: classId,
          summary: `Changed ${edits.length} attendance mark${edits.length === 1 ? "" : "s"} in ${klass.name} for ${date}`,
          before: Object.fromEntries(edits.map((x) => [x.name, x.from])),
          after: Object.fromEntries(edits.map((x) => [x.name, x.to])),
        });
      }

      // Alert only for children newly marked absent or late (not re-saves of the same mark).
      const alertIds: string[] = [];
      const titles: string[] = [];
      const messages: string[] = [];
      const kinds: string[] = [];
      const when = date === today ? "today" : `on ${prettyDate(date)}`;
      students.rows.forEach((s, i) => {
        const now = statuses[i];
        if (now === "present" || was.get(s.id) === now) return;
        alertIds.push(s.id);
        titles.push(now === "absent" ? `${s.full_name} was absent` : `${s.full_name} was late`);
        messages.push(`${s.full_name} was marked ${now} ${when} in ${klass.name}.`);
        kinds.push(`attendance_${now}`);
      });

      let alerted = 0;
      let noLogin = 0;
      let noGuardian = 0;
      if (alertIds.length > 0) {
        const sent = await c.query(
          `insert into notifications (school_id, user_id, channel, title, message, kind, student_id, event_date, status, sent_at)
           select $1, g.parent_id, 'in_app', x.title, x.msg, x.kind, x.student_id, $2, 'sent', now()
           from unnest($3::uuid[], $4::text[], $5::text[], $6::text[]) as x(student_id, title, msg, kind)
           join student_guardians g on g.student_id = x.student_id
           join users u on u.id = g.parent_id and u.school_id = g.school_id
           where u.auth_user_id is not null and u.is_active
           on conflict do nothing
           returning user_id`,
          [user.schoolId, date, alertIds, titles, messages, kinds]
        );
        alerted = new Set(sent.rows.map((r) => r.user_id)).size;

        const gaps = await c.query<{ no_login: number; no_guardian: number }>(
          `select
             (select count(distinct g.parent_id)::int from student_guardians g join users u on u.id = g.parent_id and u.school_id = g.school_id
               where g.student_id = any($1::uuid[]) and u.auth_user_id is null) as no_login,
             (select count(*)::int from unnest($1::uuid[]) as a(id)
               where not exists (select 1 from student_guardians g where g.student_id = a.id)) as no_guardian`,
          [alertIds]
        );
        noLogin = gaps.rows[0].no_login;
        noGuardian = gaps.rows[0].no_guardian;
      }

      return {
        counts: {
          present: statuses.filter((s) => s === "present").length,
          absent: statuses.filter((s) => s === "absent").length,
          late: statuses.filter((s) => s === "late").length,
        },
        newAlerts: alertIds.length,
        alerted,
        noLogin,
        noGuardian,
      };
    });

    if ("error" in result) return { error: result.error };

    revalidatePath("/attendance");
    revalidatePath("/dashboard");
    const { counts, newAlerts, alerted, noLogin, noGuardian } = result;
    const lines = [`Register saved: ${counts.present} present, ${counts.absent} absent, ${counts.late} late.`];
    if (newAlerts > 0) {
      lines.push(
        alerted > 0
          ? `${alerted} parent${alerted === 1 ? "" : "s"} alerted in the app.`
          : "No parent was alerted in the app."
      );
      if (noLogin > 0) lines.push(`${noLogin} parent${noLogin === 1 ? " has" : "s have"} no app login yet, so they weren't alerted.`);
      if (noGuardian > 0) lines.push(`${noGuardian} student${noGuardian === 1 ? " has" : "s have"} no guardian on file.`);
    }
    return { message: lines.join("\n") };
  } catch (e) {
    return { error: dbError(e) };
  }
}
