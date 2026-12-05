"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { dbError, isValidDate, lines, str, UUID_RE, type FormState } from "@/lib/form";

const TERM_NAMES = ["First Term", "Second Term", "Third Term"];

export async function addSession(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const name = str(fd, "name");

  const m = /^(\d{4})\/(\d{4})$/.exec(name);
  if (!m || Number(m[2]) !== Number(m[1]) + 1) {
    return { error: "Use the format 2026/2027 (the second year is one more than the first)." };
  }

  try {
    await withTenant(user.schoolId, (c) =>
      c.query("insert into academic_sessions (school_id, name) values ($1, $2)", [user.schoolId, name])
    );
  } catch (e) {
    return { error: dbError(e, { unique: `${name} already exists.` }) };
  }
  revalidatePath("/setup");
  return { message: `Added session ${name}. Now add its terms below.` };
}

export async function addTerm(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const sessionId = str(fd, "session_id");
  const name = str(fd, "name");
  const startsOn = str(fd, "starts_on");
  const endsOn = str(fd, "ends_on");

  if (!UUID_RE.test(sessionId)) return { error: "Choose a session." };
  if (!TERM_NAMES.includes(name)) return { error: "Choose a term." };
  if (startsOn && !isValidDate(startsOn)) return { error: "Start date is not valid." };
  if (endsOn && !isValidDate(endsOn)) return { error: "End date is not valid." };
  if (startsOn && endsOn && endsOn < startsOn) return { error: "End date must be after the start date." };

  try {
    await withTenant(user.schoolId, (c) =>
      c.query(
        "insert into terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, $3, $4, $5)",
        [user.schoolId, sessionId, name, startsOn || null, endsOn || null]
      )
    );
  } catch (e) {
    return {
      error: dbError(e, {
        unique: `${name} already exists in that session.`,
        inUse: "That session was not found.",
        check: "End date must be after the start date.",
      }),
    };
  }
  revalidatePath("/setup");
  return { message: `Added ${name}.` };
}

/** Makes one term current (and its session). Students with a class are enrolled in it automatically. */
export async function setCurrentTerm(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const termId = str(fd, "term_id");
  if (!UUID_RE.test(termId)) return { error: "Term not found." };

  try {
    const enrolled = await withTenant(user.schoolId, async (c) => {
      const t = await c.query("select session_id from terms where id = $1 and school_id = $2", [
        termId,
        user.schoolId,
      ]);
      if (!t.rows[0]) return null;

      // Clear first, then set: the "one current per school" unique index is checked row by row.
      await c.query("update terms set is_current = false where school_id = $1 and is_current", [user.schoolId]);
      await c.query("update terms set is_current = true where id = $1", [termId]);
      await c.query("update academic_sessions set is_current = false where school_id = $1 and is_current", [
        user.schoolId,
      ]);
      await c.query("update academic_sessions set is_current = true where id = $1", [t.rows[0].session_id]);

      // Results and fees join through enrollments, so every active student needs one for the new term.
      const e = await c.query(
        `insert into enrollments (school_id, student_id, term_id, class_id)
         select school_id, id, $2, class_id from students
         where school_id = $1 and status = 'active' and class_id is not null
         on conflict (student_id, term_id) do nothing`,
        [user.schoolId, termId]
      );
      return e.rowCount ?? 0;
    });
    if (enrolled === null) return { error: "Term not found." };
    revalidatePath("/", "layout");
    return { message: enrolled > 0 ? `Current term set. ${enrolled} student(s) enrolled.` : "Current term set." };
  } catch (e) {
    return { error: dbError(e) };
  }
}

export async function addClasses(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const names = lines(str(fd, "names"));
  if (names.length === 0) return { error: "Type at least one class name, one per line." };
  if (names.length > 100 || names.some((n) => n.length > 60)) {
    return { error: "Use at most 100 classes, with names under 60 characters." };
  }

  try {
    const added = await withTenant(user.schoolId, async (c) => {
      const r = await c.query(
        `insert into classes (school_id, name) select $1, unnest($2::text[])
         on conflict (school_id, name) do nothing`,
        [user.schoolId, names]
      );
      return r.rowCount ?? 0;
    });
    revalidatePath("/setup");
    const skipped = names.length - added;
    return {
      message: `Added ${added} class(es)${skipped ? `, skipped ${skipped} that already existed` : ""}.`,
    };
  } catch (e) {
    return { error: dbError(e) };
  }
}

export async function deleteClass(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  if (!UUID_RE.test(id)) return { error: "Class not found." };
  try {
    await withTenant(user.schoolId, (c) =>
      c.query("delete from classes where id = $1 and school_id = $2", [id, user.schoolId])
    );
  } catch (e) {
    return { error: dbError(e, { inUse: "This class has students or other records, so it can't be deleted." }) };
  }
  revalidatePath("/setup");
  return {};
}

export async function addSubjects(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const names = lines(str(fd, "names"));
  if (names.length === 0) return { error: "Type at least one subject, one per line." };
  if (names.length > 100 || names.some((n) => n.length > 60)) {
    return { error: "Use at most 100 subjects, with names under 60 characters." };
  }

  try {
    const added = await withTenant(user.schoolId, async (c) => {
      const r = await c.query(
        `insert into subjects (school_id, name) select $1, unnest($2::text[])
         on conflict (school_id, name) do nothing`,
        [user.schoolId, names]
      );
      return r.rowCount ?? 0;
    });
    revalidatePath("/setup");
    const skipped = names.length - added;
    return {
      message: `Added ${added} subject(s)${skipped ? `, skipped ${skipped} that already existed` : ""}.`,
    };
  } catch (e) {
    return { error: dbError(e) };
  }
}

export async function deleteSubject(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  if (!UUID_RE.test(id)) return { error: "Subject not found." };
  try {
    await withTenant(user.schoolId, (c) =>
      c.query("delete from subjects where id = $1 and school_id = $2", [id, user.schoolId])
    );
  } catch (e) {
    return { error: dbError(e, { inUse: "This subject has scores or is assigned to a class, so it can't be deleted." }) };
  }
  revalidatePath("/setup");
  return {};
}


export async function saveAdmissionSettings(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const prefix = str(fd, "prefix").trim().toUpperCase();
  const separator = str(fd, "separator");
  const includeYear = fd.get("include_year") === "on";
  const padding = Number.parseInt(str(fd, "padding"), 10);
  if (!/^[A-Z0-9]{1,12}$/.test(prefix)) return { error: "Use 1–12 letters or numbers for the prefix." };
  if (!["-", "/", ""].includes(separator)) return { error: "Choose a supported separator." };
  if (!Number.isInteger(padding) || padding < 2 || padding > 8) return { error: "Number length must be between 2 and 8 digits." };
  try {
    await withTenant(user.schoolId, async (c) => {
      await c.query(
        `insert into school_admission_settings (school_id, prefix, separator, include_year, padding)
         values ($1, $2, $3, $4, $5)
         on conflict (school_id) do update set prefix = excluded.prefix, separator = excluded.separator,
           include_year = excluded.include_year, padding = excluded.padding, updated_at = now()`,
        [user.schoolId, prefix, separator, includeYear, padding]
      );
    });
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/setup");
  revalidatePath("/students");
  return { message: "Admission number format saved. Existing student numbers will not change." };
}
