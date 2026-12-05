import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import PrintButton from "@/components/PrintButton";
import { btnPrimary, card, input, label } from "@/lib/ui";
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
        <Link href={`/fees/student/${studentId}?term=${r.term.id}`} className={btnPrimary}>Go to fees</Link>
      </div>
    );
  }

  const canRemark = isAdmin || isFormTeacher;
  const maxTotal = r.components.reduce((sum, item) => sum + item.max, 0);
  const schoolInitials = user.schoolName.trim().split(//\s+//).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const attendanceTotal = r.attendance ? r.attendance.present + r.attendance.absent + r.attendance.late : null;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={user.role === "parent" ? "/results" : `/results/reports?class=${r.student.class_id ?? ""}&term=${r.term.id}`} className="text-sm text-neutral-500 underline">← Back</Link>
        <PrintButton />
      </div>

      {user.role !== "parent" && !r.isPublished && (
        <div role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 print:hidden">
          Not published yet. Parents can&apos;t see this report card.
        </div>
      )}

      <article className="report-card-sheet mx-auto w-full max-w-[900px] border border-[#e4e7ed] bg-white p-5 shadow-sm sm:p-8 print:max-w-none print:border-0 print:p-0 print:shadow-none" aria-label="Termly report card">
        <header className="report-school-header flex items-center gap-4 border-b-[3px] border-[#c9a227] pb-5">
          <div className="flex size-[68px] shrink-0 items-center justify-center rounded-full border-2 border-[#c9a227] bg-[#14284b] text-xl font-bold text-white print:size-[62px]">
            {schoolInitials || "S"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-[family-name:var(--font-playfair)] text-xl font-bold leading-tight tracking-wide text-[#14284b] sm:text-2xl">{user.schoolName}</p>
            <p className="mt-1 text-[9px] font-semibold uppercase tracking-[.22em] text-[#9a7720]">Official student academic record</p>
          </div>
          <div className="hidden text-right text-[10px] leading-5 text-[#718096] sm:block">
            <p className="font-semibold text-[#14284b]">OMOWEX</p>
            <p>School Management</p>
          </div>
        </header>

        <div className="py-5 text-center">
          <h1 className="font-[family-name:var(--font-playfair)] text-xl font-bold tracking-[.12em] text-[#14284b] sm:text-2xl">TERMLY REPORT CARD</h1>
          <p className="mt-1 text-sm font-semibold text-[#9a7720]">{r.term.name} · {r.term.session}</p>
        </div>

        <section className="mb-5 rounded-lg border border-[#e5e9f0] bg-[#f8f9fb] p-4">
          <div className="mb-3 flex items-center justify-between border-b border-[#dce2eb] pb-2">
            <h2 className="text-[10px] font-bold uppercase tracking-[.16em] text-[#14284b]">Student information</h2>
            <span className="text-[10px] font-semibold text-[#718096]">ACADEMIC SESSION {r.term.session}</span>
          </div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-3 text-sm sm:grid-cols-4">
            <Info label="Student name" value={r.student.full_name} className="col-span-2" />
            <Info label="Admission number" value={r.student.admission_no} />
            <Info label="Class" value={r.student.class_name ?? "—"} />
          </dl>
        </section>

        <section className="mb-5">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-[10px] font-bold uppercase tracking-[.16em] text-[#14284b]">Academic performance</h2>
            <span className="text-[10px] text-[#718096]">Maximum score: {round1(maxTotal)}</span>
          </div>
          {r.subjects.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#d6dce6] p-5 text-center text-sm text-[#718096]">No scores have been entered for this term yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#dce2eb]">
              <table className="w-full min-w-[590px] border-collapse text-xs">
                <thead>
                  <tr className="bg-[#14284b] text-white">
                    <th className="px-3 py-3 text-left font-semibold">SUBJECT</th>
                    {r.components.map((component) => (
                      <th key={component.id} className="px-2 py-3 text-center font-semibold">
                        {component.name}<span className="mt-0.5 block text-[9px] font-normal text-white/70">/{component.max}</span>
                      </th>
                    ))}
                    <th className="px-2 py-3 text-center font-semibold">TOTAL</th>
                    <th className="px-2 py-3 text-center font-semibold">GRADE</th>
                    <th className="px-3 py-3 text-left font-semibold">REMARK</th>
                  </tr>
                </thead>
                <tbody>
                  {r.subjects.map((subject, index) => (
                    <tr key={subject.id} className={index % 2 === 0 ? "bg-white" : "bg-[#f7f8fa]"}>
                      <td className="border-b border-[#e8ebf0] px-3 py-3 font-semibold text-[#17243b]">{subject.name}</td>
                      {subject.scores.map((score, scoreIndex) => (
                        <td key={scoreIndex} className="border-b border-[#e8ebf0] px-2 py-3 text-center text-[#42516a]">{score ?? "—"}</td>
                      ))}
                      <td className="border-b border-[#e8ebf0] px-2 py-3 text-center font-bold text-[#14284b]">{subject.total === null ? "—" : round1(subject.total)}</td>
                      <td className="border-b border-[#e8ebf0] px-2 py-3 text-center font-bold text-[#9a7720]">{subject.grade ?? "—"}</td>
                      <td className="border-b border-[#e8ebf0] px-3 py-3 text-[#5f6b7d]">{subject.remark ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {r.subjects.length > 0 && (
          <section className="mb-5">
            <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#14284b]">Term summary</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Summary label="Total score" value={round1(r.total).toString()} detail={`Out of ${round1(maxTotal * r.subjects.length)}`} />
              <Summary label="Average" value={r.average === null ? "—" : `${round1(r.average)}%`} detail="Overall average" />
              <Summary label="Class position" value={r.position === null ? "—" : ordinal(r.position)} detail={r.classSize ? `Out of ${r.classSize} students` : "Not ranked"} />
              <Summary label="Attendance" value={r.attendance ? `${r.attendance.present + r.attendance.late}/${attendanceTotal}` : "—"} detail={r.attendance ? `${r.attendance.absent} absent · ${r.attendance.late} late` : "Not available"} />
            </div>
          </section>
        )}

        {r.bands.length > 0 && (
          <section className="mb-5 rounded-lg border border-[#e5e9f0] p-3">
            <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#14284b]">Grading key</h2>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {[...r.bands].sort((a, b) => b.min - a.min).map((band) => (
                <div key={band.id} className="flex items-center gap-1.5 text-[10px] text-[#526075]">
                  <span className="font-bold text-[#14284b]">{band.grade}</span>
                  <span>{band.min}–{band.max}</span>
                  {band.remark && <span className="text-[#8a94a5]">({band.remark})</span>}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="mb-5 grid gap-3 sm:grid-cols-2">
          <RemarkPanel title="Form teacher’s remark" value={r.teacherRemark} />
          <RemarkPanel title="Principal’s remark" value={r.principalRemark} />
        </section>

        <footer className="report-card-footer mt-7 border-t border-[#dce2eb] pt-4">
          <div className="grid grid-cols-2 gap-8">
            <div className="pt-5">
              <div className="border-t border-[#8792a3] pt-1.5 text-[10px] font-semibold text-[#526075]">Form teacher’s signature</div>
            </div>
            <div className="pt-5">
              <div className="border-t border-[#8792a3] pt-1.5 text-[10px] font-semibold text-[#526075]">Principal’s signature / school stamp</div>
            </div>
          </div>
          <p className="mt-5 text-center text-[9px] tracking-wide text-[#8a94a5]">Please keep this report card for your records · Generated with OmoweX</p>
        </footer>
      </article>

      {canRemark && (
        <section className={`${card} mx-auto mt-5 max-w-[900px] space-y-3 print:hidden`}>
          <h2 className="text-base font-semibold text-[#14284b]">Update report remarks</h2>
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

function Info({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-[9px] font-semibold uppercase tracking-wide text-[#8993a3]">{label}</dt>
      <dd className="mt-0.5 break-words text-[12px] font-bold text-[#17243b]">{value}</dd>
    </div>
  );
}

function Summary({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-lg border border-[#e5e9f0] bg-[#f8f9fb] p-3">
      <p className="text-[9px] font-bold uppercase tracking-wide text-[#7a8597]">{label}</p>
      <p className="mt-1 text-xl font-bold leading-tight text-[#14284b]">{value}</p>
      <p className="mt-1 text-[9px] text-[#8a94a5]">{detail}</p>
    </div>
  );
}

function RemarkPanel({ title, value }: { title: string; value: string | null }) {
  return (
    <div className="min-h-[76px] rounded-lg border border-[#e5e9f0] p-3">
      <h2 className="text-[9px] font-bold uppercase tracking-wide text-[#14284b]">{title}</h2>
      <p className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed text-[#526075]">{value || " "}</p>
    </div>
  );
}
