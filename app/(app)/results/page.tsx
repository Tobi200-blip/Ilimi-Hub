import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import { badge, btnPrimary, btnSecondary, card, hero, input } from "@/lib/ui";
import Progress from "@/components/Progress";
import { loadComponents, loadTerms } from "@/lib/results";
import { saveScores } from "./actions";

type Opt = { id: string; name: string };

export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "teacher", "parent");
  if (user.role === "parent") return <ParentResults userId={user.userId} schoolId={user.schoolId} />;

  const isAdmin = user.role !== "teacher";
  const sp = await searchParams;
  const askedClass = first(sp.class);
  const askedSubject = first(sp.subject);

  const data = await withTenant(user.schoolId, async (c) => {
    const term = (await loadTerms(c)).find((t) => t.is_current) ?? null;
    const components = await loadComponents(c);
    // Pairs this person may enter scores for.
    const pairs = (
      await c.query<{ class_id: string; class_name: string; subject_id: string; subject_name: string }>(
        `select cl.id as class_id, cl.name as class_name, sub.id as subject_id, sub.name as subject_name
         from class_subjects cs
         join classes cl on cl.id = cs.class_id and cl.school_id = cs.school_id
         join subjects sub on sub.id = cs.subject_id and sub.school_id = cs.school_id
         where ($1::uuid is null or cs.teacher_id = $1)
         order by cl.name, sub.name`,
        [isAdmin ? null : user.userId]
      )
    ).rows;
    const classes: Opt[] = [];
    for (const p of pairs) if (!classes.some((x) => x.id === p.class_id)) classes.push({ id: p.class_id, name: p.class_name });
    const cls = classes.find((x) => UUID_RE.test(askedClass) && x.id === askedClass) ?? classes[0] ?? null;
    const subjects: Opt[] = cls ? pairs.filter((p) => p.class_id === cls.id).map((p) => ({ id: p.subject_id, name: p.subject_name })) : [];
    const subject = subjects.find((x) => UUID_RE.test(askedSubject) && x.id === askedSubject) ?? subjects[0] ?? null;

    let rows: { id: string; full_name: string; admission_no: string; published: boolean; scores: Record<string, number> }[] = [];
    if (cls && subject && term) {
      const students = (
        await c.query<{ id: string; full_name: string; admission_no: string; published: boolean }>(
          `select s.id, s.full_name, s.admission_no,
                  coalesce((select r.is_published from report_remarks r where r.student_id = s.id and r.term_id = $2), false) as published
           from students s where s.class_id = $1 and s.status = 'active' order by s.full_name`,
          [cls.id, term.id]
        )
      ).rows;
      const sc = (
        await c.query<{ student_id: string; component_id: string; score: number }>(
          `select x.student_id, x.component_id, x.score::float8 as score
           from scores x join students s on s.id = x.student_id and s.school_id = x.school_id
           where s.class_id = $1 and x.subject_id = $2 and x.term_id = $3`,
          [cls.id, subject.id, term.id]
        )
      ).rows;
      rows = students.map((s) => ({
        ...s,
        scores: Object.fromEntries(sc.filter((x) => x.student_id === s.id).map((x) => [x.component_id, x.score])),
      }));
    }
    return { term, components, classes, cls, subjects, subject, rows };
  });

  const { term, components, classes, cls, subjects, subject, rows } = data;
  // Entry progress for this class and subject: a student is "done" once every score box has a value.
  const maxTotal = components.reduce((a, k) => a + Number(k.max), 0);
  const done = rows.filter((s) => components.length > 0 && components.every((k) => s.scores[k.id] !== undefined)).length;
  const withAny = rows.filter((s) => Object.keys(s.scores).length > 0);
  const avgPct =
    withAny.length > 0 && maxTotal > 0
      ? Math.round((withAny.reduce((a, s) => a + Object.values(s.scores).reduce((x, y) => x + y, 0), 0) / withAny.length / maxTotal) * 100)
      : null;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Results</h1>
          <p className="text-sm text-neutral-500">{term ? `${term.name}, ${term.session}` : "No current term set"}</p>
        </div>
        <Link href="/results/reports" className={btnSecondary}>
          Report cards
        </Link>
      </div>

      {!term && (
        <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          There is no current term yet.{" "}
          {isAdmin ? (
            <Link href="/setup" className="font-medium underline">
              Set one under Setup
            </Link>
          ) : (
            "Ask your admin to set it."
          )}
        </div>
      )}

      {term && components.length === 0 && (
        <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          Grading isn&apos;t set up yet.{" "}
          {isAdmin ? (
            <Link href="/setup/grading" className="font-medium underline">
              Set it up now
            </Link>
          ) : (
            "Ask your admin to set it up."
          )}
        </div>
      )}

      {!cls ? (
        <div className={`${card} text-sm text-neutral-600`}>
          {isAdmin ? (
            <>
              No class offers any subject yet. Choose subjects for each class under{" "}
              <Link href="/setup" className="underline">
                Setup
              </Link>
              , then Teachers.
            </>
          ) : (
            "You haven't been assigned any subjects yet. Ask your admin to assign you under Setup, then Teachers."
          )}
        </div>
      ) : (
        <>
          {classes.length > 1 && (
            <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1" aria-label="Classes">
              {classes.map((x) => (
                <Link
                  key={x.id}
                  href={`/results?class=${x.id}`}
                  aria-current={x.id === cls.id ? "page" : undefined}
                  className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium ${
                    x.id === cls.id ? "bg-brand-700 text-white" : "border border-neutral-200 bg-white hover:bg-neutral-100"
                  }`}
                >
                  {x.name}
                </Link>
              ))}
            </nav>
          )}
          {subjects.length > 1 && (
            <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1" aria-label="Subjects">
              {subjects.map((x) => (
                <Link
                  key={x.id}
                  href={`/results?class=${cls.id}&subject=${x.id}`}
                  aria-current={x.id === subject?.id ? "page" : undefined}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium ${
                    x.id === subject?.id ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white hover:bg-neutral-100"
                  }`}
                >
                  {x.name}
                </Link>
              ))}
            </nav>
          )}

          {term && subject && components.length > 0 && rows.length > 0 && (
            <section className={`${hero} space-y-3`} aria-label="Score entry summary">
              <p className="text-sm font-medium text-white/85">
                {cls.name} · {subject.name}
              </p>
              <p className="flex flex-wrap items-end gap-x-2">
                <span className="text-4xl font-semibold leading-tight">{avgPct === null ? "—" : `${avgPct}%`}</span>
                <span className="pb-1 text-sm text-white/85">class average</span>
              </p>
              <Progress onDark percent={(done / rows.length) * 100} label="Scores entered" />
              <p className="text-xs text-white/85">
                {done} of {rows.length} students have all scores entered
              </p>
            </section>
          )}

          {term && subject && components.length > 0 && (
            <section className={`${card} space-y-4`}>
              <div>
                <h2 className="text-base font-semibold">
                  {cls.name} · {subject.name}
                </h2>
                <p className="text-sm text-neutral-500">
                  Leave a box empty if there is no score yet.
                </p>
              </div>
              {rows.length === 0 ? (
                <p className="text-sm text-neutral-500">No active students in this class yet.</p>
              ) : (
                <ActionForm key={`${cls.id}-${subject.id}`} action={saveScores} className="space-y-4">
                  <input type="hidden" name="class_id" value={cls.id} />
                  <input type="hidden" name="subject_id" value={subject.id} />
                  <ul className="divide-y divide-neutral-100">
                    {rows.map((s) => {
                      const locked = s.published && !isAdmin;
                      return (
                        <li key={s.id} className="space-y-2 py-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="min-w-0 truncate font-medium">{s.full_name}</p>
                            {s.published && <span className={`${badge} shrink-0 bg-green-50 text-green-700`}>Published</span>}
                          </div>
                          <div className="flex flex-wrap gap-3">
                            {components.map((k) => (
                              <label key={k.id} className="text-xs text-neutral-500">
                                {k.name} <span className="text-neutral-400">/ {k.max}</span>
                                <input
                                  name={`sc_${s.id}_${k.id}`}
                                  inputMode="decimal"
                                  autoComplete="off"
                                  defaultValue={s.scores[k.id] ?? ""}
                                  disabled={locked}
                                  aria-label={`${s.full_name} ${k.name}`}
                                  className={`${input} mt-1 w-24 text-center`}
                                />
                              </label>
                            ))}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <button className={`${btnPrimary} w-full py-3`}>Save scores</button>
                </ActionForm>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

async function ParentResults({ userId, schoolId }: { userId: string; schoolId: string }) {
  const kids = await withTenant(schoolId, async (c) => {
    const r = await c.query<{ id: string; full_name: string; class_name: string | null; term_id: string | null; term: string | null; session: string | null; held: boolean }>(
      `select s.id, s.full_name, cl.name as class_name, t.id as term_id, t.name as term, a.name as session,
              (exists (select 1 from fee_settings where hold_results_until_cleared) and coalesce((select b.balance from fee_balances b where b.student_id = s.id and b.term_id = t.id), 0) > 0.004) as held
       from student_guardians g
       join students s on s.id = g.student_id and s.school_id = g.school_id
       left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
       left join report_remarks r on r.student_id = s.id and r.school_id = s.school_id and r.is_published
       left join terms t on t.id = r.term_id and t.school_id = r.school_id
       left join academic_sessions a on a.id = t.session_id and a.school_id = t.school_id
       where g.parent_id = $1
       order by s.full_name, a.name desc, t.name desc`,
      [userId]
    );
    const by = new Map<string, { id: string; full_name: string; class_name: string | null; terms: { id: string; label: string; held: boolean }[] }>();
    for (const row of r.rows) {
      const k = by.get(row.id) ?? { id: row.id, full_name: row.full_name, class_name: row.class_name, terms: [] };
      if (row.term_id) k.terms.push({ id: row.term_id, label: `${row.term}, ${row.session}`, held: row.held });
      by.set(row.id, k);
    }
    return [...by.values()];
  });

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Results</h1>
      {kids.length === 0 ? (
        <div className={`${card} text-sm text-neutral-600`}>No child is linked to your account yet. Please ask the school office.</div>
      ) : (
        kids.map((k) => (
          <section key={k.id} className={`${card} space-y-3`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700" aria-hidden>
                  {k.full_name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                </span>
                <p className="min-w-0 truncate font-medium">{k.full_name}</p>
              </div>
              {k.class_name && <span className={badge}>{k.class_name}</span>}
            </div>
            {k.terms.length === 0 ? (
              <p className="text-sm text-neutral-500">No report card has been released yet. You&apos;ll get an alert when it is.</p>
            ) : (
              <ul className="space-y-2">
                {k.terms.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3">
                    <span className="text-sm">{t.label}</span>
                    <Link href={`/results/report/${k.id}?term=${t.id}`} className={btnSecondary}>
                      {t.held ? "On hold: fees owing" : "View report card"}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}
    </>
  );
}
