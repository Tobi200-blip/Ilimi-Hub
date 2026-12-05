import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import PrintButton from "@/components/PrintButton";
import { btnPrimary, card, hero, input, label } from "@/lib/ui";
import { heldForFees, loadReport, loadTerms, ordinal, round1 } from "@/lib/results";
import { saveRemarks } from "../../reports/actions";

export default async function ReportCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ studentId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "teacher", "parent");
  const { studentId } = await params;
  if (!UUID_RE.test(studentId)) notFound();
  const askedTerm = first((await searchParams).term);
  const isAdmin = user.role === "proprietor" || user.role === "admin";

  const out = await withTenant(user.schoolId, async (c) => {
    // Who may open this report card.
    let isFormTeacher = false;
    if (user.role === "parent") {
      const g = await c.query("select 1 from student_guardians where student_id = $1 and parent_id = $2", [studentId, user.userId]);
      if (g.rowCount === 0) return null;
    } else if (user.role === "teacher") {
      const t = await c.query<{ form: boolean; teaches: boolean }>(
        `select coalesce(cl.teacher_id = $2, false) as form,
                exists (select 1 from class_subjects cs where cs.class_id = s.class_id and cs.teacher_id = $2) as teaches
         from students s left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id where s.id = $1`,
        [studentId, user.userId]
      );
      if (t.rowCount === 0 || !(t.rows[0].form || t.rows[0].teaches)) return null;
      isFormTeacher = t.rows[0].form;
    }
    const terms = await loadTerms(c);
    const term = terms.find((t) => UUID_RE.test(askedTerm) && t.id === askedTerm) ?? terms.find((t) => t.is_current) ?? terms[0];
    if (!term) return null;
    const report = await loadReport(c, studentId, term.id);
    if (!report) return null;
    if (user.role === "parent" && !report.isPublished) return null;
    const held = user.role === "parent" && (await heldForFees(c, studentId, term.id));
    return { report, isFormTeacher, held };
  });
  if (!out) notFound();
  const { report: r, isFormTeacher, held } = out;
  if (held) {
    return (
      <div className={`${card} space-y-3`}>
        <h1 className="text-2xl font-semibold tracking-tight">{r.student.full_name}&apos;s report card is on hold</h1>
        <p className="text-sm text-neutral-600">The school releases report cards once the term&apos;s fees are cleared. You can pay online or see the school office.</p>
        <Link href={`/fees/student/${studentId}?term=${r.term.id}`} className={btnPrimary}>
          Go to fees
        </Link>
      </div>
    );
  }
  const canRemark = isAdmin || isFormTeacher;
  const cols = r.components;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={user.role === "parent" ? "/results" : `/results/reports?class=${r.student.class_id ?? ""}&term=${r.term.id}`} className="text-sm text-neutral-500 underline">
          ← Back
        </Link>
        <PrintButton />
      </div>

      {user.role !== "parent" && !r.isPublished && (
        <div role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 print:hidden">
          Not published yet. Parents can&apos;t see this report card.
        </div>
      )}

      {r.subjects.length > 0 && (
        <section className={`${hero} space-y-4 print:hidden`} aria-label="Summary">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xl font-semibold">{r.student.full_name}</p>
              <p className="text-xs text-white/85">
                {r.student.class_name ?? "No class"} · {r.term.name}, {r.term.session}
              </p>
            </div>
            {r.position !== null && (
              <span className="shrink-0 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white">
                Position {ordinal(r.position)} of {r.classSize}
              </span>
            )}
          </div>
          <div className="flex gap-8">
            <div>
              <p className="text-3xl font-bold leading-tight">{r.average === null ? "—" : `${round1(r.average)}%`}</p>
              <p className="text-xs text-white/85">Average</p>
            </div>
            <div>
              <p className="text-3xl font-bold leading-tight">{round1(r.total)}</p>
              <p className="text-xs text-white/85">Total score</p>
            </div>
            <div>
              <p className="text-3xl font-bold leading-tight">{r.subjects.length}</p>
              <p className="text-xs text-white/85">Subjects</p>
            </div>
          </div>
        </section>
      )}

      <article className={`${card} space-y-5 print:border-0 print:p-0 print:shadow-none`} aria-label="Report card">
        <header className="space-y-1 border-b border-neutral-200 pb-4 text-center">
          <p className="text-lg font-bold">{user.schoolName}</p>
          <p className="text-sm font-medium uppercase tracking-wide text-neutral-600">Student report card</p>
          <p className="text-sm text-neutral-500">
            {r.term.name} · {r.term.session}
          </p>
        </header>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          <div className="col-span-2">
            <dt className="text-xs text-neutral-500">Name</dt>
            <dd className="font-medium">{r.student.full_name}</dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-500">Admission no.</dt>
            <dd className="font-medium">{r.student.admission_no}</dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-500">Class</dt>
            <dd className="font-medium">{r.student.class_name ?? "—"}</dd>
          </div>
        </dl>

        {r.subjects.length === 0 ? (
          <p className="text-sm text-neutral-500">No scores have been entered for this term yet.</p>
        ) : (
          <div className="-mx-1">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-neutral-300 text-left text-xs uppercase text-neutral-500">
                  <th className="px-1 py-2 font-medium">Subject</th>
                  {cols.map((k) => (
                    <th key={k.id} className="px-1 py-2 text-center font-medium">
                      {k.name}
                      <span className="block font-normal normal-case">/{k.max}</span>
                    </th>
                  ))}
                  <th className="px-1 py-2 text-center font-medium">Total</th>
                  <th className="px-1 py-2 text-center font-medium">Grade</th>
                  <th className="hidden px-1 py-2 font-medium sm:table-cell">Remark</th>
                </tr>
              </thead>
              <tbody>
                {r.subjects.map((s) => (
                  <tr key={s.id} className="border-b border-neutral-100">
                    <td className="px-1 py-2 font-medium">{s.name}</td>
                    {s.scores.map((v, i) => (
                      <td key={i} className="px-1 py-2 text-center">
                        {v ?? "—"}
                      </td>
                    ))}
                    <td className="px-1 py-2 text-center font-semibold">{s.total === null ? "—" : round1(s.total)}</td>
                    <td className="px-1 py-2 text-center font-semibold">{s.grade ?? "—"}</td>
                    <td className="hidden px-1 py-2 text-neutral-600 sm:table-cell">{s.remark ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {r.subjects.length > 0 && (
          <dl className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
            <div className="rounded-lg bg-neutral-50 p-3">
              <dt className="text-xs text-neutral-500">Total score</dt>
              <dd className="text-lg font-semibold">{round1(r.total)}</dd>
            </div>
            <div className="rounded-lg bg-neutral-50 p-3">
              <dt className="text-xs text-neutral-500">Average</dt>
              <dd className="text-lg font-semibold">{r.average === null ? "—" : `${round1(r.average)}%`}</dd>
            </div>
            <div className="rounded-lg bg-neutral-50 p-3">
              <dt className="text-xs text-neutral-500">Position</dt>
              <dd className="text-lg font-semibold">{r.position === null ? "—" : `${ordinal(r.position)} of ${r.classSize}`}</dd>
            </div>
            <div className="rounded-lg bg-neutral-50 p-3">
              <dt className="text-xs text-neutral-500">Attendance</dt>
              <dd className="text-lg font-semibold">
                {r.attendance ? `${r.attendance.present + r.attendance.late}${r.attendance.opened > 0 ? ` of ${r.attendance.opened}` : ""} days present` : "—"}
              </dd>
              {r.attendance && (
                <dd className="text-xs text-neutral-500">
                  {r.attendance.absent} absent · {r.attendance.late} late
                </dd>
              )}
            </div>
          </dl>
        )}

        {(r.teacherRemark || r.principalRemark) && (
          <div className="space-y-3 text-sm">
            {r.teacherRemark && (
              <p>
                <span className="font-semibold">Form teacher&apos;s remark: </span>
                {r.teacherRemark}
              </p>
            )}
            {r.principalRemark && (
              <p>
                <span className="font-semibold">Principal&apos;s remark: </span>
                {r.principalRemark}
              </p>
            )}
          </div>
        )}

        {r.bands.length > 0 && (
          <p className="border-t border-neutral-100 pt-3 text-xs text-neutral-500">
            Grades: {[...r.bands].sort((a, b) => b.min - a.min).map((b) => `${b.grade} ${b.min}–${b.max}`).join(" · ")}
          </p>
        )}
      </article>

      {canRemark && (
        <section className={`${card} space-y-3 print:hidden`}>
          <h2 className="text-base font-semibold">Remarks</h2>
          <ActionForm action={saveRemarks} className="space-y-3">
            <input type="hidden" name="student_id" value={r.student.id} />
            <input type="hidden" name="term_id" value={r.term.id} />
            <label className={label}>
              Form teacher&apos;s remark
              <textarea name="teacher_remark" rows={3} maxLength={400} defaultValue={r.teacherRemark ?? ""} className={`${input} mt-1`} />
            </label>
            {isAdmin && (
              <label className={label}>
                Principal&apos;s remark
                <textarea name="principal_remark" rows={3} maxLength={400} defaultValue={r.principalRemark ?? ""} className={`${input} mt-1`} />
              </label>
            )}
            <button className={btnPrimary}>Save remarks</button>
          </ActionForm>
        </section>
      )}
    </>
  );
}
