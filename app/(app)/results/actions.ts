"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { dbError, str, UUID_RE, type FormState } from "@/lib/form";
import { loadComponents } from "@/lib/results";
import { audit } from "@/lib/audit";

/**
 * Saves one subject's scores for one class, this term.
 * Subject teachers can only enter scores for the subjects they teach in that class.
 * Once a student's report is published, only admins can change their scores.
 * A blank box means "no score yet" and clears any earlier score.
 */
export async function saveScores(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin", "teacher");
  const isAdmin = user.role !== "teacher";
  const classId = str(fd, "class_id");
  const subjectId = str(fd, "subject_id");
  const requestedTermId = str(fd, "term_id");
  if (!UUID_RE.test(classId) || !UUID_RE.test(subjectId)) return { error: "Class or subject not found." };
  if (requestedTermId && !UUID_RE.test(requestedTermId)) return { error: "Academic term not found." };

  try {
    const result = await withTenant(user.schoolId, async (c) => {
      const term = requestedTermId
        ? (await c.query<{ id: string; name: string }>("select id, name from terms where id = $1", [requestedTermId])).rows[0]
        : (await c.query<{ id: string; name: string }>("select id, name from terms where is_current")).rows[0];
      if (!term) return { error: "There is no current term. Ask your admin to set one under Setup." };

      const cs = await c.query<{ subject: string }>(
        `select sub.name as subject from class_subjects cs
         join subjects sub on sub.id = cs.subject_id and sub.school_id = cs.school_id
         where cs.class_id = $1 and cs.subject_id = $2 and ($3::uuid is null or cs.teacher_id = $3)`,
        [classId, subjectId, isAdmin ? null : user.userId]
      );
      if (cs.rowCount === 0) return { error: "You can only enter scores for subjects you teach in this class." };

      const comps = await loadComponents(c);
      if (comps.length === 0) return { error: "Grading isn't set up yet. Ask your admin to set it under Setup, then Grading." };

      const students = (
        await c.query<{ id: string; full_name: string; published: boolean }>(
          `select s.id, s.full_name,
                  coalesce((select r.is_published from report_remarks r where r.student_id = s.id and r.term_id = $2), false) as published
           from students s where s.class_id = $1 and s.status = 'active'`,
          [classId, term.id]
        )
      ).rows;

      const errors: string[] = [];
      const upS: string[] = [], upC: string[] = [], upV: number[] = [];
      const delS: string[] = [], delC: string[] = [];
      let skipped = 0;
      for (const s of students) {
        if (s.published && !isAdmin) {
          skipped++;
          continue;
        }
        for (const k of comps) {
          // A box that wasn't submitted at all means "leave as is"; an empty box means "clear it".
          if (!fd.has(`sc_${s.id}_${k.id}`)) continue;
          const raw = str(fd, `sc_${s.id}_${k.id}`);
          if (raw === "") {
            delS.push(s.id);
            delC.push(k.id);
            continue;
          }
          const v = /^\d+(\.\d{1,2})?$/.test(raw) ? Number(raw) : NaN;
          if (!(v >= 0 && v <= k.max)) {
            errors.push(`${s.full_name}: ${k.name} must be a number from 0 to ${k.max}.`);
            continue;
          }
          upS.push(s.id);
          upC.push(k.id);
          upV.push(v);
        }
      }
      if (errors.length > 0) {
        return { error: "Some scores need fixing. Nothing was saved.", details: errors.slice(0, 8) };
      }

      // Admins may correct a published result, but every change is written to the audit log.
      const changes: { id: string; name: string; diff: Record<string, [number | null, number | null]> }[] = [];
      if (isAdmin) {
        const pub = students.filter((s) => s.published);
        if (pub.length > 0) {
          const old = await c.query<{ student_id: string; component_id: string; score: number }>(
            "select student_id, component_id, score::float8 as score from scores where subject_id = $1 and term_id = $2 and student_id = any($3::uuid[])",
            [subjectId, term.id, pub.map((s) => s.id)]
          );
          const was = new Map(old.rows.map((r) => [`${r.student_id}|${r.component_id}`, r.score]));
          const now = new Map<string, number | null>();
          upS.forEach((sid, i) => now.set(`${sid}|${upC[i]}`, upV[i]));
          delS.forEach((sid, i) => now.set(`${sid}|${delC[i]}`, null));
          for (const s of pub) {
            const diff: Record<string, [number | null, number | null]> = {};
            for (const k of comps) {
              if (!now.has(`${s.id}|${k.id}`)) continue; // not part of this save
              const a = was.get(`${s.id}|${k.id}`) ?? null;
              const b = now.get(`${s.id}|${k.id}`) ?? null;
              if (a !== b) diff[k.name] = [a, b];
            }
            if (Object.keys(diff).length > 0) changes.push({ id: s.id, name: s.full_name, diff });
          }
        }
      }

      if (upS.length > 0) {
        await c.query(
          `insert into scores (school_id, student_id, subject_id, term_id, component_id, score, entered_by)
           select $1, x.s, $2, $3, x.c, x.v, $4 from unnest($5::uuid[], $6::uuid[], $7::numeric[]) as x(s, c, v)
           on conflict (student_id, subject_id, term_id, component_id)
           do update set score = excluded.score, entered_by = excluded.entered_by`,
          [user.schoolId, subjectId, term.id, user.userId, upS, upC, upV]
        );
      }
      if (delS.length > 0) {
        await c.query(
          `delete from scores where subject_id = $1 and term_id = $2
             and (student_id, component_id) in (select s, c from unnest($3::uuid[], $4::uuid[]) as x(s, c))`,
          [subjectId, term.id, delS, delC]
        );
      }
      for (const ch of changes) {
        await audit(c, user, {
          action: "scores.edit_published",
          entity: "student",
          entityId: ch.id,
          summary: `Changed published ${cs.rows[0].subject} scores for ${ch.name} (${term.name})`,
          before: Object.fromEntries(Object.entries(ch.diff).map(([k, v]) => [k, v[0]])),
          after: Object.fromEntries(Object.entries(ch.diff).map(([k, v]) => [k, v[1]])),
        });
      }
      return { saved: upS.length, subject: cs.rows[0].subject, term: term.name, skipped };
    });
    if ("error" in result) return { error: result.error, details: result.details };
    revalidatePath("/results");
    return {
      message:
        `Saved ${result.saved} score${result.saved === 1 ? "" : "s"} for ${result.subject}, ${result.term}.` +
        (result.skipped > 0 ? `\n${result.skipped} student${result.skipped === 1 ? "'s" : "s'"} results are already published, so an admin has to change those.` : ""),
    };
  } catch (e) {
    return { error: dbError(e, { check: "A score is higher than the maximum for that assessment." }) };
  }
}
