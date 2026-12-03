"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { lagosToday } from "@/lib/dates";
import { audit } from "@/lib/audit";
import { dbError, str, UUID_RE, type FormState } from "@/lib/form";

/**
 * Publishes (or hides) a whole class's report cards for a term. Admin and proprietor only.
 * Parents with an app login get one alert per child when a report card is published.
 * Only students who actually have scores are published.
 */
export async function setPublished(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const classId = str(fd, "class_id");
  const termId = str(fd, "term_id");
  const publish = str(fd, "publish") === "1";
  if (!UUID_RE.test(classId) || !UUID_RE.test(termId)) return { error: "Class or term not found." };

  try {
    const result = await withTenant(user.schoolId, async (c) => {
      const term = (await c.query<{ name: string }>("select name from terms where id = $1", [termId])).rows[0];
      const cls = (await c.query<{ name: string }>("select name from classes where id = $1", [classId])).rows[0];
      if (!term || !cls) return { error: "Class or term not found." };

      const withScores = (
        await c.query<{ id: string }>(
          `select distinct s.id from students s join scores x on x.student_id = s.id and x.school_id = s.school_id
           where s.class_id = $1 and s.status = 'active' and x.term_id = $2`,
          [classId, termId]
        )
      ).rows.map((r) => r.id);
      if (withScores.length === 0) return { error: "No scores have been entered for this class yet." };

      if (!publish) {
        await c.query(
          "update report_remarks set is_published = false where term_id = $1 and student_id = any($2::uuid[])",
          [termId, withScores]
        );
        await audit(c, user, {
          action: "results.hide",
          entity: "class",
          entityId: classId,
          summary: `Hid ${withScores.length} report card${withScores.length === 1 ? "" : "s"} for ${cls.name} (${term.name})`,
        });
        return { count: withScores.length, alerted: 0, publish };
      }

      await c.query(
        `insert into report_remarks (school_id, student_id, term_id, is_published)
         select $1, x, $2, true from unnest($3::uuid[]) as x
         on conflict (student_id, term_id) do update set is_published = true`,
        [user.schoolId, termId, withScores]
      );
      const sent = await c.query<{ user_id: string }>(
        `insert into notifications (school_id, user_id, channel, title, message, kind, student_id, event_date, status, sent_at)
         select $1, g.parent_id, 'in_app', s.full_name || '''s results are ready',
                $2 || ' results for ' || s.full_name || ' are now available. Open Results to view the report card.',
                'results_published', s.id, $3, 'sent', now()
         from students s
         join student_guardians g on g.student_id = s.id and g.school_id = s.school_id
         join users u on u.id = g.parent_id and u.school_id = g.school_id
         where s.id = any($4::uuid[]) and u.auth_user_id is not null and u.is_active
         on conflict do nothing
         returning user_id`,
        [user.schoolId, term.name, lagosToday(), withScores]
      );
      await audit(c, user, {
        action: "results.publish",
        entity: "class",
        entityId: classId,
        summary: `Published ${withScores.length} report card${withScores.length === 1 ? "" : "s"} for ${cls.name} (${term.name})`,
      });
      return { count: withScores.length, alerted: new Set(sent.rows.map((r) => r.user_id)).size, publish };
    });
    if ("error" in result) return { error: result.error };
    revalidatePath("/results", "layout");
    return {
      message: result.publish
        ? `Published ${result.count} report card${result.count === 1 ? "" : "s"}. ${result.alerted} parent${result.alerted === 1 ? "" : "s"} alerted in the app.`
        : `Hidden ${result.count} report card${result.count === 1 ? "" : "s"} from parents.`,
    };
  } catch (e) {
    return { error: dbError(e) };
  }
}

/**
 * Saves remarks on one student's report card.
 * The form teacher (or an admin) writes the teacher's remark; only admins write the principal's remark.
 */
export async function saveRemarks(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin", "teacher");
  const isAdmin = user.role !== "teacher";
  const studentId = str(fd, "student_id");
  const termId = str(fd, "term_id");
  const teacher = str(fd, "teacher_remark");
  const principal = str(fd, "principal_remark");
  if (!UUID_RE.test(studentId) || !UUID_RE.test(termId)) return { error: "Student or term not found." };
  if (teacher.length > 400 || principal.length > 400) return { error: "Keep each remark under 400 characters." };

  try {
    const result = await withTenant(user.schoolId, async (c) => {
      const st = await c.query<{ teacher_id: string | null }>(
        `select cl.teacher_id from students s left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id where s.id = $1`,
        [studentId]
      );
      const term = await c.query("select 1 from terms where id = $1", [termId]);
      if (st.rowCount === 0 || term.rowCount === 0) return { error: "Student or term not found." };
      const isFormTeacher = st.rows[0].teacher_id === user.userId;
      if (!isAdmin && !isFormTeacher) return { error: "Only the form teacher or an admin can write remarks." };

      const prev = (
        await c.query<{ teacher_remark: string | null; principal_remark: string | null; is_published: boolean }>(
          "select teacher_remark, principal_remark, is_published from report_remarks where student_id = $1 and term_id = $2",
          [studentId, termId]
        )
      ).rows[0];
      await c.query(
        `insert into report_remarks (school_id, student_id, term_id, teacher_remark, principal_remark)
         values ($1, $2, $3, $4, $5)
         on conflict (student_id, term_id) do update set
           teacher_remark = excluded.teacher_remark,
           principal_remark = case when $6 then excluded.principal_remark else report_remarks.principal_remark end`,
        [user.schoolId, studentId, termId, teacher || null, isAdmin ? principal || null : null, isAdmin]
      );
      const newTeacher = teacher || null;
      const newPrincipal = isAdmin ? principal || null : (prev?.principal_remark ?? null);
      if (prev?.is_published && (newTeacher !== (prev.teacher_remark ?? null) || newPrincipal !== (prev.principal_remark ?? null))) {
        await audit(c, user, {
          action: "remarks.edit_published",
          entity: "student",
          entityId: studentId,
          summary: "Changed remarks on a published report card",
          before: { teacher: prev.teacher_remark, principal: prev.principal_remark },
          after: { teacher: newTeacher, principal: newPrincipal },
        });
      }
      return {};
    });
    if ("error" in result) return { error: result.error };
    revalidatePath(`/results/report/${studentId}`);
    return { message: "Remarks saved." };
  } catch (e) {
    return { error: dbError(e) };
  }
}
