"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { dbError, str, UUID_RE, type FormState } from "@/lib/form";

/** Saves one class's form teacher and which subjects it offers (and who teaches each). */
export async function saveClassTeaching(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const classId = str(fd, "class_id");
  const formTeacher = str(fd, "form_teacher_id");
  if (!UUID_RE.test(classId)) return { error: "Class not found." };
  if (formTeacher && !UUID_RE.test(formTeacher)) return { error: "Choose a teacher from the list." };

  try {
    const result = await withTenant(user.schoolId, async (c) => {
      const cls = await c.query("select 1 from classes where id = $1", [classId]);
      if (cls.rowCount === 0) return { error: "Class not found." };

      const staff = await c.query<{ id: string }>(
        "select id from users where is_active and role in ('proprietor', 'admin', 'teacher')"
      );
      const allowed = new Set(staff.rows.map((r) => r.id));
      if (formTeacher && !allowed.has(formTeacher)) return { error: "That teacher is not active." };

      const subjects = await c.query<{ id: string }>("select id from subjects");
      const subjectIds: string[] = [];
      const teacherIds: (string | null)[] = [];
      for (const s of subjects.rows) {
        if (fd.get(`offer_${s.id}`) !== "on") continue;
        const t = str(fd, `teacher_${s.id}`);
        if (t && (!UUID_RE.test(t) || !allowed.has(t))) return { error: "One of the teachers is not active." };
        subjectIds.push(s.id);
        teacherIds.push(t || null);
      }

      await c.query("update classes set teacher_id = $2 where id = $1", [classId, formTeacher || null]);
      await c.query("delete from class_subjects where class_id = $1 and subject_id <> all($2::uuid[])", [classId, subjectIds]);
      if (subjectIds.length > 0) {
        await c.query(
          `insert into class_subjects (school_id, class_id, subject_id, teacher_id)
           select $1, $2, x.s, x.t from unnest($3::uuid[], $4::uuid[]) as x(s, t)
           on conflict (class_id, subject_id) do update set teacher_id = excluded.teacher_id`,
          [user.schoolId, classId, subjectIds, teacherIds]
        );
      }
      return { saved: subjectIds.length };
    });
    if ("error" in result) return { error: result.error };
    revalidatePath("/setup/assignments");
    return { message: `Saved. This class offers ${result.saved} subject(s).` };
  } catch (e) {
    return { error: dbError(e) };
  }
}
