"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { dbError, str, UUID_RE, type FormState } from "@/lib/form";
import { DEFAULT_BANDS, DEFAULT_COMPONENTS } from "@/lib/results";

const num = (s: string) => (s !== "" && /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN);

/** Fills in the usual CA 1 / CA 2 / Exam split and A–F scale, but only for whichever is still empty. */
export async function useDefaults(): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  try {
    await withTenant(user.schoolId, async (c) => {
      const comps = await c.query("select 1 from assessment_components limit 1");
      if (comps.rowCount === 0) {
        for (const [i, [name, max]] of DEFAULT_COMPONENTS.entries()) {
          await c.query("insert into assessment_components (school_id, name, max_score, sort_order) values ($1,$2,$3,$4)", [user.schoolId, name, max, i + 1]);
        }
      }
      const bands = await c.query("select 1 from grade_scale limit 1");
      if (bands.rowCount === 0) {
        for (const [min, max, grade, remark] of DEFAULT_BANDS) {
          await c.query("insert into grade_scale (school_id, min_score, max_score, grade, remark) values ($1,$2,$3,$4,$5)", [user.schoolId, min, max, grade, remark]);
        }
      }
    });
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/setup/grading");
  return { message: "Standard grading added. You can change anything below." };
}

export async function addComponent(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const name = str(fd, "name");
  const max = num(str(fd, "max"));
  if (!name || name.length > 40) return { error: "Give the assessment a name under 40 characters, like CA 1 or Exam." };
  if (!(max > 0 && max <= 100)) return { error: "The maximum score must be between 1 and 100." };
  try {
    await withTenant(user.schoolId, async (c) => {
      const next = (await c.query<{ n: number }>("select coalesce(max(sort_order), 0) + 1 as n from assessment_components")).rows[0].n;
      await c.query("insert into assessment_components (school_id, name, max_score, sort_order) values ($1,$2,$3,$4)", [user.schoolId, name, max, next]);
    });
  } catch (e) {
    return { error: dbError(e, { unique: "You already have an assessment with that name." }) };
  }
  revalidatePath("/setup/grading");
  return { message: `Added ${name}.` };
}

export async function deleteComponent(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  if (!UUID_RE.test(id)) return { error: "Not found." };
  try {
    await withTenant(user.schoolId, (c) => c.query("delete from assessment_components where id = $1", [id]));
  } catch (e) {
    return { error: dbError(e, { inUse: "Scores have already been entered for this assessment, so it can't be deleted." }) };
  }
  revalidatePath("/setup/grading");
  return {};
}

export async function addBand(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const min = num(str(fd, "min"));
  const max = num(str(fd, "max"));
  const grade = str(fd, "grade");
  const remark = str(fd, "remark");
  if (!grade || grade.length > 3) return { error: "The grade should be 1 to 3 characters, like A or B2." };
  if (!(min >= 0 && max <= 100 && min <= max)) return { error: "Scores must be between 0 and 100, with the first number not above the second." };
  if (remark.length > 40) return { error: "Keep the remark under 40 characters." };
  try {
    const clash = await withTenant(user.schoolId, async (c) => {
      const over = await c.query("select 1 from grade_scale where min_score <= $2 and max_score >= $1", [min, max]);
      if ((over.rowCount ?? 0) > 0) return true;
      await c.query("insert into grade_scale (school_id, min_score, max_score, grade, remark) values ($1,$2,$3,$4,$5)", [user.schoolId, min, max, grade, remark || null]);
      return false;
    });
    if (clash) return { error: "Those scores overlap a grade you already have. Delete or adjust that one first." };
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/setup/grading");
  return { message: `Added grade ${grade}.` };
}

export async function deleteBand(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  if (!UUID_RE.test(id)) return { error: "Not found." };
  try {
    await withTenant(user.schoolId, (c) => c.query("delete from grade_scale where id = $1", [id]));
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/setup/grading");
  return {};
}
