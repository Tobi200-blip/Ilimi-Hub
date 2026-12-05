"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { PoolClient } from "pg";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { parseCsv } from "@/lib/csv";
import { dbError, isPlausibleDob, MIN_DOB, str, UUID_RE, type FormState } from "@/lib/form";

const STATUSES = ["active", "graduated", "withdrawn", "suspended"];
const MAX_IMPORT_ROWS = 1000;

type Fields = {
  admission_no: string;
  full_name: string;
  gender: string | null;
  date_of_birth: string | null;
  class_id: string | null;
};


async function nextAdmissionNumber(c: PoolClient, schoolId: string): Promise<string> {
  await c.query("insert into school_admission_settings (school_id) values ($1) on conflict (school_id) do nothing", [schoolId]);
  for (let attempt = 0; attempt < 100; attempt++) {
    const r = await c.query<{prefix:string; separator:string; include_year:boolean; padding:number; allocated_number:string}>(
      `update school_admission_settings
       set next_number = case when include_year and sequence_year <> extract(year from current_date)::integer then 2 else next_number + 1 end,
           sequence_year = extract(year from current_date)::integer, updated_at = now()
       where school_id = $1
       returning prefix, separator, include_year, padding, (next_number - 1)::text as allocated_number`,
      [schoolId]
    );
    const setting = r.rows[0];
    if (!setting) throw new Error("Admission number settings are unavailable.");
    const serial = setting.allocated_number.padStart(setting.padding, "0");
    const parts = setting.include_year ? [setting.prefix, String(new Date().getFullYear()), serial] : [setting.prefix, serial];
    const candidate = parts.join(setting.separator);
    const exists = await c.query("select 1 from students where school_id = $1 and admission_no = $2", [schoolId, candidate]);
    if (exists.rowCount === 0) return candidate;
  }
  throw new Error("Could not generate a unique admission number. Review the school's admission number settings.");
}

function readStudent(fd: FormData, allowGeneratedAdmission = false): { fields?: Fields; error?: string } {
  const admission_no = str(fd, "admission_no");
  const full_name = str(fd, "full_name");
  const gender = str(fd, "gender");
  const dob = str(fd, "date_of_birth");
  const class_id = str(fd, "class_id");

  if ((!admission_no && !allowGeneratedAdmission) || admission_no.length > 40) return { error: "Enter an admission number (up to 40 characters)." };
  if (!full_name || full_name.length > 120) return { error: "Enter the student's full name." };
  if (gender && gender !== "male" && gender !== "female") return { error: "Choose male or female." };
  if (dob && !isPlausibleDob(dob)) {
    return { error: `Date of birth must be a real date between ${MIN_DOB.slice(0, 4)} and today.` };
  }
  if (class_id && !UUID_RE.test(class_id)) return { error: "Choose a class from the list." };

  return {
    fields: {
      admission_no,
      full_name,
      gender: gender || null,
      date_of_birth: dob || null,
      class_id: class_id || null,
    },
  };
}

/** Puts the student in the current term's class (does nothing if no term is current). */
async function syncEnrollment(c: PoolClient, schoolId: string, studentId: string, classId: string | null) {
  if (!classId) return;
  await c.query(
    `insert into enrollments (school_id, student_id, term_id, class_id)
     select $1, $2, id, $3 from terms where school_id = $1 and is_current
     on conflict (student_id, term_id) do update set class_id = excluded.class_id`,
    [schoolId, studentId, classId]
  );
}

const DUPLICATE = "A student with that admission number already exists.";
const BAD_CLASS = "That class was not found.";

export async function createStudent(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const { fields, error } = readStudent(fd, true);
  if (!fields) return { error };

  try {
    await withTenant(user.schoolId, async (c) => {
      const admissionNo = fields.admission_no || await nextAdmissionNumber(c, user.schoolId);
      const r = await c.query(
        `insert into students (school_id, admission_no, full_name, gender, date_of_birth, class_id)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [user.schoolId, admissionNo, fields.full_name, fields.gender, fields.date_of_birth, fields.class_id]
      );
      await syncEnrollment(c, user.schoolId, r.rows[0].id, fields.class_id);
    });
  } catch (e) {
    return { error: dbError(e, { unique: DUPLICATE, inUse: BAD_CLASS }) };
  }
  revalidatePath("/students");
  redirect("/students");
}

export async function updateStudent(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  if (!UUID_RE.test(id)) return { error: "Student not found." };
  const status = str(fd, "status");
  if (!STATUSES.includes(status)) return { error: "Choose a status." };
  const { fields, error } = readStudent(fd);
  if (!fields) return { error };

  try {
    const found = await withTenant(user.schoolId, async (c) => {
      const r = await c.query(
        `update students set admission_no = $3, full_name = $4, gender = $5, date_of_birth = $6,
                class_id = $7, status = $8
         where id = $1 and school_id = $2`,
        [id, user.schoolId, fields.admission_no, fields.full_name, fields.gender, fields.date_of_birth, fields.class_id, status]
      );
      if (r.rowCount === 0) return false;
      if (status === "active") await syncEnrollment(c, user.schoolId, id, fields.class_id);
      return true;
    });
    if (!found) return { error: "Student not found." };
  } catch (e) {
    return { error: dbError(e, { unique: DUPLICATE, inUse: BAD_CLASS }) };
  }
  revalidatePath("/students");
  redirect("/students");
}

// ---------- CSV import ----------

const HEADERS: Record<string, "admission_no" | "full_name" | "gender" | "dob" | "class"> = {
  admissionno: "admission_no",
  admissionnumber: "admission_no",
  admno: "admission_no",
  regno: "admission_no",
  fullname: "full_name",
  name: "full_name",
  studentname: "full_name",
  gender: "gender",
  sex: "gender",
  dateofbirth: "dob",
  dob: "dob",
  birthdate: "dob",
  class: "class",
  classname: "class",
};

/** Accepts YYYY-MM-DD or DD/MM/YYYY (also - and . separators). Returns ISO date or null if invalid. */
function normaliseDate(raw: string): string | null {
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(raw);
  let y: string, m: string, d: string;
  if (iso) [, y, m, d] = iso;
  else if (dmy) [, d, m, y] = dmy;
  else return null;
  const s = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return isPlausibleDob(s) ? s : null;
}

export async function importStudents(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");

  let text = str(fd, "csv");
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > 900_000) return { error: "That file is too large. Split it into smaller files (under 1,000 students each)." };
    text = await file.text();
  }
  if (!text.trim()) return { error: "Choose a CSV file or paste your list." };

  const rows = parseCsv(text);
  if (rows.length === 0) return { error: "Choose a CSV file or paste your list." };
  const header = rows[0].map((h) => HEADERS[h.toLowerCase().replace(/[^a-z]/g, "")]);
  const col = (k: string) => header.indexOf(k as never);
  if (col("admission_no") < 0 || col("full_name") < 0) {
    return { error: "The first row must have headings, including admission_no and full_name." };
  }
  const data = rows.slice(1);
  if (data.length === 0) return { error: "No students found under the headings." };
  if (data.length > MAX_IMPORT_ROWS) return { error: `Import at most ${MAX_IMPORT_ROWS} students at a time.` };

  const problems: string[] = [];
  const cell = (r: string[], k: string) => (col(k) >= 0 ? (r[col(k)] ?? "").trim() : "");

  const result = await withTenant(user.schoolId, async (c) => {
    const classRows = await c.query<{ id: string; name: string }>("select id, name from classes");
    const classByName = new Map(classRows.rows.map((x) => [x.name.toLowerCase(), x.id]));
    const existing = await c.query<{ admission_no: string }>("select admission_no from students");
    const taken = new Set(existing.rows.map((x) => x.admission_no.toLowerCase()));

    const seen = new Set<string>();
    const out = { adm: [] as string[], name: [] as string[], gender: [] as (string | null)[], dob: [] as (string | null)[], cls: [] as (string | null)[] };

    data.forEach((r, i) => {
      const line = i + 1;
      const adm = cell(r, "admission_no");
      const name = cell(r, "full_name");
      const g = cell(r, "gender").toLowerCase();
      const dobRaw = cell(r, "dob");
      const clsRaw = cell(r, "class");
      const before = problems.length;

      if (!adm || adm.length > 40) problems.push(`Row ${line}: admission number is missing or too long.`);
      else if (taken.has(adm.toLowerCase())) problems.push(`Row ${line}: ${adm} already exists.`);
      else if (seen.has(adm.toLowerCase())) problems.push(`Row ${line}: ${adm} appears twice in the file.`);
      if (!name || name.length > 120) problems.push(`Row ${line}: name is missing or too long.`);

      let gender: string | null = null;
      if (g) {
        if (["male", "m"].includes(g)) gender = "male";
        else if (["female", "f"].includes(g)) gender = "female";
        else problems.push(`Row ${line}: gender must be male or female.`);
      }
      let dob: string | null = null;
      if (dobRaw) {
        dob = normaliseDate(dobRaw);
        if (!dob) problems.push(`Row ${line}: date of birth "${dobRaw}" is not valid (use DD/MM/YYYY).`);
      }
      let cls: string | null = null;
      if (clsRaw) {
        cls = classByName.get(clsRaw.toLowerCase()) ?? null;
        if (!cls) problems.push(`Row ${line}: class "${clsRaw}" does not exist. Add it under Setup first.`);
      }

      seen.add(adm.toLowerCase());
      if (problems.length === before) {
        out.adm.push(adm);
        out.name.push(name);
        out.gender.push(gender);
        out.dob.push(dob);
        out.cls.push(cls);
      }
    });

    if (problems.length > 0) return null; // all or nothing

    const ins = await c.query<{ id: string; class_id: string | null }>(
      `insert into students (school_id, admission_no, full_name, gender, date_of_birth, class_id)
       select $1, a, n, g, d, k
       from unnest($2::text[], $3::text[], $4::text[], $5::date[], $6::uuid[]) as t(a, n, g, d, k)
       returning id, class_id`,
      [user.schoolId, out.adm, out.name, out.gender, out.dob, out.cls]
    );

    const withClass = ins.rows.filter((s) => s.class_id);
    if (withClass.length > 0) {
      await c.query(
        `insert into enrollments (school_id, student_id, term_id, class_id)
         select $1, x.sid, t.id, x.cid
         from unnest($2::uuid[], $3::uuid[]) as x(sid, cid)
         cross join (select id from terms where school_id = $1 and is_current) t
         on conflict (student_id, term_id) do nothing`,
        [user.schoolId, withClass.map((s) => s.id), withClass.map((s) => s.class_id)]
      );
    }
    return ins.rowCount ?? 0;
  }).catch((e) => ({ failed: dbError(e, { unique: "Some admission numbers already exist." }) }));

  if (result !== null && typeof result === "object") return { error: result.failed };
  if (result === null) {
    return {
      error: `Found ${problems.length} problem(s). Nothing was imported. Fix them and upload again.`,
      details: problems.slice(0, 15).concat(problems.length > 15 ? [`…and ${problems.length - 15} more.`] : []),
    };
  }
  revalidatePath("/students");
  return { message: `Imported ${result} student(s).` };
}
