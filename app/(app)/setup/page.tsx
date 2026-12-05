import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import ActionForm from "@/components/ActionForm";
import { badge, btnDanger, btnPrimary, btnSmall, card, input, label } from "@/lib/ui";
import {
  addClasses,
  addSession,
  addSubjects,
  addTerm,
  deleteClass,
  deleteSubject,
  setCurrentTerm,
  saveAdmissionSettings,
} from "./actions";

type SessionRow = { id: string; name: string; is_current: boolean };
type TermRow = {
  id: string;
  session_id: string;
  name: string;
  is_current: boolean;
  starts: string | null;
  ends: string | null;
};
type ClassRow = { id: string; name: string; students: number };
type SubjectRow = { id: string; name: string };

export default async function SetupPage() {
  const user = await requireUser("proprietor", "admin");

  const data = await withTenant(user.schoolId, async (c) => {
    const sessions = await c.query<SessionRow>(
      "select id, name, is_current from academic_sessions order by name desc"
    );
    const terms = await c.query<TermRow>(
      `select id, session_id, name, is_current,
              to_char(starts_on, 'DD Mon YYYY') as starts, to_char(ends_on, 'DD Mon YYYY') as ends
       from terms order by name`
    );
    const classes = await c.query<ClassRow>(
      `select c.id, c.name, (select count(*) from students s where s.class_id = c.id)::int as students
       from classes c order by c.name`
    );
    const subjects = await c.query<SubjectRow>("select id, name from subjects order by name");
    const admission = await c.query<{prefix:string; separator:string; include_year:boolean; padding:number}>(
      "select prefix, separator, include_year, padding from school_admission_settings where school_id = $1",
      [user.schoolId]
    );
    return { sessions: sessions.rows, terms: terms.rows, classes: classes.rows, subjects: subjects.rows, admission: admission.rows[0] ?? {prefix:"ADM", separator:"-", include_year:true, padding:4} };
  });

  const hasCurrentTerm = data.terms.some((t) => t.is_current);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">School setup</h1>
        <p className="text-sm text-neutral-500">
          Set these up once: the session and terms, your classes, and your subjects.
        </p>
      </div>

      <Link href="/setup/grading" className={`${card} flex items-center justify-between gap-3 hover:bg-neutral-50`}>
        <span>
          <span className="block font-semibold">Grading</span>
          <span className="text-sm text-neutral-500">CA and exam columns, and the grade scale</span>
        </span>
        <span aria-hidden="true">→</span>
      </Link>

      <Link href="/activity" className={`${card} flex items-center justify-between gap-3 hover:bg-neutral-50`}>
        <span>
          <span className="block font-semibold">Activity log</span>
          <span className="text-sm text-neutral-500">Who changed what, and when</span>
        </span>
        <span aria-hidden="true">→</span>
      </Link>

      {/* ADMISSION NUMBER FORMAT */}
      <section className={`${card} space-y-4`}>
        <div>
          <h2 className="text-base font-semibold">Admission number format</h2>
          <p className="text-sm text-neutral-500">Set the default format for new students. Existing admission numbers are never changed.</p>
        </div>
        <ActionForm action={saveAdmissionSettings} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Prefix
              <input name="prefix" required maxLength={12} defaultValue={data.admission.prefix} className={`${input} mt-1`} />
            </label>
            <label className={label}>Separator
              <select name="separator" defaultValue={data.admission.separator} className={`${input} mt-1`}>
                <option value="-">Hyphen (-)</option><option value="/">Slash (/)</option><option value="">None</option>
              </select>
            </label>
            <label className={label}>Number length
              <select name="padding" defaultValue={String(data.admission.padding)} className={`${input} mt-1`}>
                {[3,4,5,6,7,8].map(n => <option key={n} value={n}>{n} digits</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="include_year" defaultChecked={data.admission.include_year} className="h-4 w-4" />
              Include current year
            </label>
          </div>
          <p className="rounded-lg bg-neutral-50 p-3 text-sm text-neutral-600">
            Example: <strong>{data.admission.prefix}{data.admission.separator}{data.admission.include_year ? new Date().getFullYear() + data.admission.separator : ""}{"0".repeat(data.admission.padding)}</strong> (the final digits are generated automatically).
          </p>
          <button className={btnPrimary}>Save admission format</button>
        </ActionForm>
      </section>

      {/* SESSIONS AND TERMS */}
      <section className={`${card} space-y-4`}>
        <h2 className="text-base font-semibold">1. Sessions and terms</h2>

        {!hasCurrentTerm && data.terms.length > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No current term yet. Press “Make current” on the term that is running now.
          </p>
        )}

        {data.sessions.length === 0 ? (
          <p className="text-sm text-neutral-500">No sessions yet. Add your first one below.</p>
        ) : (
          <ul className="space-y-3">
            {data.sessions.map((s) => {
              const terms = data.terms.filter((t) => t.session_id === s.id);
              return (
                <li key={s.id} className="rounded-lg border border-neutral-200 p-3">
                  <p className="font-medium">
                    {s.name} {s.is_current && <span className={badge}>Current session</span>}
                  </p>
                  {terms.length === 0 ? (
                    <p className="mt-1 text-sm text-neutral-500">No terms yet.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {terms.map((t) => (
                        <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span>
                            {t.name}
                            {t.starts && (
                              <span className="text-neutral-500">
                                {" "}
                                · {t.starts}
                                {t.ends ? ` to ${t.ends}` : ""}
                              </span>
                            )}{" "}
                            {t.is_current && <span className={badge}>Current term</span>}
                          </span>
                          {!t.is_current && (
                            <ActionForm action={setCurrentTerm} confirm={`Make ${t.name} (${s.name}) the current term?`}>
                              <input type="hidden" name="term_id" value={t.id} />
                              <button className={btnSmall}>Make current</button>
                            </ActionForm>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <ActionForm action={addSession} resetOnSuccess className="flex flex-wrap items-end gap-2">
          <label className={`${label} flex-1`}>
            New session
            <input name="name" placeholder="2026/2027" required className={`${input} mt-1`} />
          </label>
          <button className={btnPrimary}>Add session</button>
        </ActionForm>

        {data.sessions.length > 0 && (
          <ActionForm action={addTerm} resetOnSuccess className="space-y-3 border-t border-neutral-100 pt-4">
            <p className="text-sm font-medium">Add a term</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>
                Session
                <select name="session_id" required className={`${input} mt-1`} defaultValue={data.sessions[0].id}>
                  {data.sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                Term
                <select name="name" required className={`${input} mt-1`}>
                  <option>First Term</option>
                  <option>Second Term</option>
                  <option>Third Term</option>
                </select>
              </label>
              <label className={label}>
                Starts (optional)
                <input type="date" name="starts_on" className={`${input} mt-1`} />
              </label>
              <label className={label}>
                Ends (optional)
                <input type="date" name="ends_on" className={`${input} mt-1`} />
              </label>
            </div>
            <button className={btnPrimary}>Add term</button>
          </ActionForm>
        )}
      </section>

      {/* CLASSES */}
      <section className={`${card} space-y-4`}>
        <h2 className="text-base font-semibold">2. Classes</h2>
        {data.classes.length === 0 ? (
          <p className="text-sm text-neutral-500">No classes yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {data.classes.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {c.name} <span className="text-neutral-500">· {c.students} student(s)</span>
                </span>
                <div className="flex items-center gap-2">
                  <Link href={`/setup/assignments?class=${c.id}`} className={btnSmall}>
                    Teachers
                  </Link>
                  <ActionForm action={deleteClass} confirm={`Delete class ${c.name}?`}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className={btnDanger}>Delete</button>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={addClasses} resetOnSuccess className="space-y-2">
          <label className={label}>
            Add classes (one per line)
            <textarea name="names" rows={4} placeholder={"JSS 1A\nJSS 1B\nJSS 2A"} className={`${input} mt-1`} />
          </label>
          <button className={btnPrimary}>Add classes</button>
        </ActionForm>
      </section>

      {/* SUBJECTS */}
      <section className={`${card} space-y-4`}>
        <h2 className="text-base font-semibold">3. Subjects</h2>
        {data.subjects.length === 0 ? (
          <p className="text-sm text-neutral-500">No subjects yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {data.subjects.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>{s.name}</span>
                <ActionForm action={deleteSubject} confirm={`Delete subject ${s.name}?`}>
                  <input type="hidden" name="id" value={s.id} />
                  <button className={btnDanger}>Delete</button>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={addSubjects} resetOnSuccess className="space-y-2">
          <label className={label}>
            Add subjects (one per line)
            <textarea
              name="names"
              rows={4}
              placeholder={"Mathematics\nEnglish Language\nBasic Science"}
              className={`${input} mt-1`}
            />
          </label>
          <button className={btnPrimary}>Add subjects</button>
        </ActionForm>
      </section>
    </>
  );
}
