import { lagosToday } from "@/lib/dates";
import { schoolDays } from "@/lib/calendar";
import type { PoolClient } from "pg";

export type Component = { id: string; name: string; max: number };
export type Band = { id: string; min: number; max: number; grade: string; remark: string | null };

// The usual Nigerian split: two continuous assessments and an exam, out of 100.
export const DEFAULT_COMPONENTS: [string, number][] = [
  ["CA 1", 20],
  ["CA 2", 20],
  ["Exam", 60],
];
export const DEFAULT_BANDS: [number, number, string, string][] = [
  [70, 100, "A", "Excellent"],
  [60, 69, "B", "Very good"],
  [50, 59, "C", "Good"],
  [45, 49, "D", "Fair"],
  [40, 44, "E", "Pass"],
  [0, 39, "F", "Fail"],
];

export const round1 = (n: number) => Math.round(n * 10) / 10;

/** The band with the highest minimum that the percentage reaches (so 69.5 still lands in B, not in a gap). */
export function gradeFor(pct: number, bands: Band[]): Band | null {
  let best: Band | null = null;
  for (const b of bands) if (b.min <= pct && (!best || b.min > best.min)) best = b;
  return best;
}

export async function loadComponents(c: PoolClient): Promise<Component[]> {
  const r = await c.query<Component>(
    "select id, name, max_score::float8 as max from assessment_components order by sort_order, name"
  );
  return r.rows;
}

export async function loadBands(c: PoolClient): Promise<Band[]> {
  const r = await c.query<Band>(
    "select id, min_score::float8 as min, max_score::float8 as max, grade, remark from grade_scale order by min_score desc"
  );
  return r.rows;
}

export type TermInfo = { id: string; name: string; session: string; starts: string | null; ends: string | null; is_current: boolean };

export async function loadTerms(c: PoolClient): Promise<TermInfo[]> {
  const r = await c.query<TermInfo>(
    `select t.id, t.name, a.name as session, t.starts_on::text as starts, t.ends_on::text as ends, t.is_current
     from terms t join academic_sessions a on a.id = t.session_id and a.school_id = t.school_id
     order by a.name desc, t.name`
  );
  return r.rows;
}

export type SubjectLine = {
  id: string;
  name: string;
  scores: (number | null)[]; // one per component, same order as Report.components
  total: number | null;
  pct: number | null;
  grade: string | null;
  remark: string | null;
};

export type Report = {
  student: { id: string; full_name: string; admission_no: string; class_id: string | null; class_name: string | null };
  term: TermInfo;
  components: Component[];
  bands: Band[];
  subjects: SubjectLine[];
  total: number;
  average: number | null; // average percentage across scored subjects
  position: number | null;
  classSize: number;
  attendance: { present: number; absent: number; late: number; opened: number } | null;
  teacherRemark: string | null;
  principalRemark: string | null;
  isPublished: boolean;
};

export async function loadReport(c: PoolClient, studentId: string, termId: string): Promise<Report | null> {
  const st = await c.query<Report["student"]>(
    `select s.id, s.full_name, s.admission_no, s.class_id, cl.name as class_name
     from students s left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
     where s.id = $1`,
    [studentId]
  );
  const student = st.rows[0];
  if (!student) return null;
  const term = (await loadTerms(c)).find((t) => t.id === termId);
  if (!term) return null;

  const components = await loadComponents(c);
  const bands = await loadBands(c);
  const maxSum = components.reduce((a, x) => a + x.max, 0);

  const sc = await c.query<{ subject_id: string; subject: string; component_id: string; score: number }>(
    `select sub.id as subject_id, sub.name as subject, x.component_id, x.score::float8 as score
     from scores x join subjects sub on sub.id = x.subject_id and sub.school_id = x.school_id
     where x.student_id = $1 and x.term_id = $2
     order by sub.name`,
    [studentId, termId]
  );
  const bySubject = new Map<string, SubjectLine>();
  for (const row of sc.rows) {
    let line = bySubject.get(row.subject_id);
    if (!line) {
      line = { id: row.subject_id, name: row.subject, scores: components.map(() => null), total: 0, pct: null, grade: null, remark: null };
      bySubject.set(row.subject_id, line);
    }
    const i = components.findIndex((k) => k.id === row.component_id);
    if (i >= 0) {
      line.scores[i] = row.score;
      line.total = (line.total ?? 0) + row.score;
    }
  }
  const subjects = [...bySubject.values()];
  for (const s of subjects) {
    s.pct = maxSum > 0 && s.total !== null ? (s.total / maxSum) * 100 : null;
    const g = s.pct === null ? null : gradeFor(s.pct, bands);
    s.grade = g?.grade ?? null;
    s.remark = g?.remark ?? null;
  }
  const total = subjects.reduce((a, s) => a + (s.total ?? 0), 0);
  const average = subjects.length > 0 ? subjects.reduce((a, s) => a + (s.pct ?? 0), 0) / subjects.length : null;

  // Position among the active students of the same class who have scores this term, ranked on their average
  // per subject (so a student who takes fewer subjects isn't ranked lower for it). Ties share a position.
  let position: number | null = null;
  let classSize = 0;
  if (student.class_id) {
    const t = await c.query<{ student_id: string; total: number }>(
      `select x.student_id, (sum(x.score) / count(distinct x.subject_id))::float8 as total
       from scores x join students s on s.id = x.student_id and s.school_id = x.school_id
       where s.class_id = $1 and x.term_id = $2 and s.status = 'active'
       group by x.student_id`,
      [student.class_id, termId]
    );
    classSize = t.rows.length;
    const mine = t.rows.find((r) => r.student_id === studentId);
    if (mine) position = 1 + t.rows.filter((r) => r.total > mine.total).length;
  }

  // Attendance for the term so far. "Opened" is the number of school days (Mon to Fri, minus holidays and
  // closures on the school calendar) on which this class's register was actually taken, so a day nobody
  // took the register is never counted against the student.
  let attendance: Report["attendance"] = null;
  if (term.starts && term.ends) {
    const upTo = term.ends < lagosToday() ? term.ends : lagosToday();
    const a = await c.query<{ present: number; absent: number; late: number }>(
      `select count(*) filter (where status = 'present')::int as present,
              count(*) filter (where status = 'absent')::int as absent,
              count(*) filter (where status = 'late')::int as late
       from student_attendance where student_id = $1 and date between $2 and $3`,
      [studentId, term.starts, upTo]
    );
    const reg = await c.query<{ d: string }>(
      `select distinct to_char(a.date, 'YYYY-MM-DD') as d
       from student_attendance a join students s on s.id = a.student_id and s.school_id = a.school_id
       where s.class_id = $1 and a.date between $2 and $3`,
      [student.class_id, term.starts, upTo]
    );
    const open = new Set(await schoolDays(c, term.starts, upTo));
    attendance = { ...a.rows[0], opened: reg.rows.filter((x) => open.has(x.d)).length };
  }

  const rm = (
    await c.query<{ teacher_remark: string | null; principal_remark: string | null; is_published: boolean }>(
      "select teacher_remark, principal_remark, is_published from report_remarks where student_id = $1 and term_id = $2",
      [studentId, termId]
    )
  ).rows[0];

  return {
    student,
    term,
    components,
    bands,
    subjects,
    total,
    average,
    position,
    classSize,
    attendance,
    teacherRemark: rm?.teacher_remark ?? null,
    principalRemark: rm?.principal_remark ?? null,
    isPublished: rm?.is_published ?? false,
  };
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/**
 * True when the school chose to hold report cards until fees are cleared, and this student still owes for the term.
 * Only parents are held back; staff always see results. Run inside withTenant().
 */
export async function heldForFees(c: import("pg").PoolClient, studentId: string, termId: string): Promise<boolean> {
  const r = await c.query<{ held: boolean }>(
    `select exists (select 1 from fee_settings where hold_results_until_cleared)
        and coalesce((select balance from fee_balances where student_id = $1 and term_id = $2), 0) > 0.004 as held`,
    [studentId, termId]
  );
  return r.rows[0]?.held === true;
}
