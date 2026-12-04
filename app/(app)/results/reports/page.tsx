import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import { badge, btnPrimary, btnSecondary, btnSmall, card } from "@/lib/ui";
import { loadTerms, ordinal, round1 } from "@/lib/results";
import { setPublished } from "./actions";

type Row = { id: string; full_name: string; subjects: number; total: number; published: boolean };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "teacher");
  const isAdmin = user.role !== "teacher";
  const sp = await searchParams;
  const askedClass = first(sp.class);
  const askedTerm = first(sp.term);

  const data = await withTenant(user.schoolId, async (c) => {
    const terms = await loadTerms(c);
    const term = terms.find((t) => UUID_RE.test(askedTerm) && t.id === askedTerm) ?? terms.find((t) => t.is_current) ?? terms[0] ?? null;
    // Admins see every class; teachers see the classes they are form teacher of.
    const classes = (
      await c.query<{ id: string; name: string }>(
        "select id, name from classes where ($1::uuid is null or teacher_id = $1) order by name",
        [isAdmin ? null : user.userId]
      )
    ).rows;
    const cls = classes.find((x) => UUID_RE.test(askedClass) && x.id === askedClass) ?? classes[0] ?? null;
    let rows: Row[] = [];
    if (cls && term) {
      rows = (
        await c.query<Row>(
          `select s.id, s.full_name,
                  (select count(distinct x.subject_id) from scores x where x.student_id = s.id and x.term_id = $2)::int as subjects,
                  coalesce((select sum(x.score) from scores x where x.student_id = s.id and x.term_id = $2), 0)::float8 as total,
                  coalesce((select r.is_published from report_remarks r where r.student_id = s.id and r.term_id = $2), false) as published
           from students s where s.class_id = $1 and s.status = 'active' order by s.full_name`,
          [cls.id, term.id]
        )
      ).rows;
    }
    return { terms, term, classes, cls, rows };
  });
  const { terms, term, classes, cls, rows } = data;

  // Same ranking the report card uses (by average per subject): ties share a position.
  const scored = rows.filter((r) => r.subjects > 0);
  const avg = (r: Row) => r.total / r.subjects;
  const position = (r: Row) => 1 + scored.filter((o) => avg(o) > avg(r)).length;
  const publishedCount = scored.filter((r) => r.published).length;

  const q = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ ...(cls ? { class: cls.id } : {}), ...(term ? { term: term.id } : {}), ...extra });
    return `/results/reports?${p.toString()}`;
  };

  return (
    <>
      <div>
        <Link href="/results" className="text-sm text-neutral-500 underline">
          ← Results
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Report cards</h1>
        <p className="text-sm text-neutral-500">{term ? `${term.name}, ${term.session}` : "No term set up yet"}</p>
      </div>

      {terms.length > 1 && (
        <form method="get" className="flex flex-wrap items-end gap-2">
          {cls && <input type="hidden" name="class" value={cls.id} />}
          <select name="term" defaultValue={term?.id} aria-label="Term" className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm">
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}, {t.session}
              </option>
            ))}
          </select>
          <button className={btnSecondary}>Show</button>
        </form>
      )}

      {classes.length > 1 && (
        <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1" aria-label="Classes">
          {classes.map((x) => (
            <Link
              key={x.id}
              href={q({ class: x.id })}
              aria-current={x.id === cls?.id ? "page" : undefined}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${
                x.id === cls?.id ? "bg-brand-700 text-white" : "border border-neutral-300 bg-white hover:bg-neutral-100"
              }`}
            >
              {x.name}
            </Link>
          ))}
        </nav>
      )}

      {!cls || !term ? (
        <div className={`${card} text-sm text-neutral-600`}>
          {isAdmin ? "Add a term and classes under Setup first." : "You aren't the form teacher of a class yet."}
        </div>
      ) : (
        <section className={`${card} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">{cls.name}</h2>
              <p className="text-sm text-neutral-500">
                {scored.length} of {rows.length} students have scores · {publishedCount} published
              </p>
            </div>
            {isAdmin && scored.length > 0 && (
              <div className="flex gap-2">
                <ActionForm
                  action={setPublished}
                  confirm={`Publish ${scored.length} report card${scored.length === 1 ? "" : "s"} for ${cls.name}? Parents will be alerted once.`}
                >
                  <input type="hidden" name="class_id" value={cls.id} />
                  <input type="hidden" name="term_id" value={term.id} />
                  <input type="hidden" name="publish" value="1" />
                  <button className={btnPrimary}>Publish class</button>
                </ActionForm>
                {publishedCount > 0 && (
                  <ActionForm action={setPublished} confirm={`Hide these report cards from parents?`}>
                    <input type="hidden" name="class_id" value={cls.id} />
                    <input type="hidden" name="term_id" value={term.id} />
                    <input type="hidden" name="publish" value="0" />
                    <button className={btnSecondary}>Hide</button>
                  </ActionForm>
                )}
              </div>
            )}
          </div>

          {rows.length === 0 ? (
            <p className="text-sm text-neutral-500">No active students in this class.</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {rows.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.full_name}</p>
                    <p className="text-xs text-neutral-500">
                      {r.subjects === 0
                        ? "No scores yet"
                        : `${r.subjects} subject${r.subjects === 1 ? "" : "s"} · total ${round1(r.total)} · ${ordinal(position(r))}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {r.published && <span className={`${badge} bg-green-50 text-green-700`}>Published</span>}
                    <Link href={`/results/report/${r.id}?term=${term.id}`} className={btnSmall}>
                      Open
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
