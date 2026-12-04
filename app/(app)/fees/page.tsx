import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import { badge, btnPrimary, btnSecondary, card, hero, input, tile } from "@/lib/ui";
import Progress from "@/components/Progress";
import { naira } from "@/lib/dates";
import { loadTerms } from "@/lib/results";
import { METHOD_LABEL, nairaShort } from "@/lib/fees";

type Total = { expected: number; received: number; outstanding: number };
type ClassRow = Total & { id: string; name: string; students: number };
type Debtor = { id: string; full_name: string; admission_no: string; class_name: string | null; balance: number };

export default async function FeesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "parent");
  if (user.role === "parent") return <ParentFees userId={user.userId} schoolId={user.schoolId} />;

  const sp = await searchParams;
  const askedTerm = first(sp.term);
  const q = first(sp.q).trim().slice(0, 60);

  const data = await withTenant(user.schoolId, async (c) => {
    const terms = await loadTerms(c);
    const term = terms.find((t) => UUID_RE.test(askedTerm) && t.id === askedTerm) ?? terms.find((t) => t.is_current) ?? terms[0] ?? null;
    if (!term) return { terms, term: null };

    // Active students only; the same balance view the student page uses.
    const total = (
      await c.query<Total>(
        `select coalesce(sum(b.charged + b.surcharges - b.discounts), 0)::float8 as expected,
                coalesce(sum(b.paid), 0)::float8 as received,
                coalesce(sum(greatest(b.balance, 0)), 0)::float8 as outstanding
         from fee_balances b join students s on s.id = b.student_id and s.school_id = b.school_id
         where b.term_id = $1 and s.status = 'active'`,
        [term.id]
      )
    ).rows[0];
    const classes = (
      await c.query<ClassRow>(
        `select cl.id, cl.name, count(*)::int as students,
                coalesce(sum(b.charged + b.surcharges - b.discounts), 0)::float8 as expected,
                coalesce(sum(b.paid), 0)::float8 as received,
                coalesce(sum(greatest(b.balance, 0)), 0)::float8 as outstanding
         from fee_balances b
         join students s on s.id = b.student_id and s.school_id = b.school_id
         join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
         where b.term_id = $1 and s.status = 'active'
         group by cl.id, cl.name order by cl.name`,
        [term.id]
      )
    ).rows;
    const like = q ? `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%` : null;
    const people = (
      await c.query<Debtor>(
        `select s.id, s.full_name, s.admission_no, cl.name as class_name, coalesce(b.balance, 0)::float8 as balance
         from students s
         left join fee_balances b on b.student_id = s.id and b.term_id = $1
         left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
         where s.status = 'active'
           and ($2::text is null or s.full_name ilike $2 or s.admission_no ilike $2)
           and ($2::text is not null or coalesce(b.balance, 0) > 0)
         order by ${like ? "s.full_name" : "b.balance desc, s.full_name"} limit 25`,
        [term.id, like]
      )
    ).rows;
    const recent = (
      await c.query<{ id: string; amount: string; when: string; student: string; receipt_no: string | null }>(
        `select p.id, p.amount::text, to_char(p.paid_at at time zone 'Africa/Lagos', 'DD Mon, HH24:MI') as "when", s.full_name as student, p.receipt_no
         from payments p join students s on s.id = p.student_id and s.school_id = p.school_id
         where p.term_id = $1 and p.status = 'success' order by p.paid_at desc limit 5`,
        [term.id]
      )
    ).rows;
    const overdue = (
      await c.query<{ students: number; amount: number; planned: number }>(
        `select count(*) filter (where d.overdue > 0)::int as students,
                coalesce(sum(d.overdue), 0)::float8 as amount,
                count(*)::int as planned
         from fee_due d join students s on s.id = d.student_id and s.school_id = d.school_id
         where d.term_id = $1 and s.status = 'active'`,
        [term.id]
      )
    ).rows[0];
    const byMethod = (
      await c.query<{ method: string; amount: number }>(
        "select coalesce(method, 'other') as method, sum(amount)::float8 as amount from payments where term_id = $1 and status = 'success' group by 1 order by 2 desc",
        [term.id]
      )
    ).rows;
    return { terms, term, total, classes, people, recent, overdue, byMethod };
  });

  const { terms, term } = data;
  if (!term || !("total" in data)) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Fees</h1>
        <div className={`${card} text-sm text-neutral-600`}>
          Add a term under{" "}
          <Link href="/setup" className="underline">
            Setup
          </Link>{" "}
          first.
        </div>
      </>
    );
  }
  const { total, classes, people, recent, overdue, byMethod } = data;
  const rate = total.expected > 0 ? Math.round((total.received / total.expected) * 100) : 0;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Fees</h1>
          <p className="text-sm text-neutral-500">
            {term.name}, {term.session}
          </p>
        </div>
        <Link href={`/fees/setup?term=${term.id}`} className={btnSecondary}>
          Fee setup
        </Link>
      </div>

      {terms.length > 1 && (
        <form method="get" className="flex flex-wrap items-end gap-2">
          <select name="term" defaultValue={term.id} aria-label="Term" className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm">
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}, {t.session}
              </option>
            ))}
          </select>
          <button className={btnSecondary}>Show</button>
        </form>
      )}

      {total.expected === 0 ? (
        <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          No fees are set for this term yet.{" "}
          <Link href={`/fees/setup?term=${term.id}`} className="font-medium underline">
            Set them up
          </Link>
        </div>
      ) : (
        <>
          <section className={`${hero} space-y-3`} aria-label="Collection summary">
            <p className="text-sm font-medium text-white/85">Collected this term</p>
            <p className="flex flex-wrap items-end gap-x-2">
              <span className="text-4xl font-semibold leading-tight">{nairaShort(total.received)}</span>
              <span className="pb-1 text-sm text-white/85">of {nairaShort(total.expected)}</span>
            </p>
            <Progress onDark percent={rate} label="Fees collected" />
            <p className="text-xs text-white/85">{rate}% collected</p>
          </section>
          <section className="grid grid-cols-2 gap-3" aria-label="Still to collect">
            <div className={`${tile} space-y-1`}>
              <p className="text-xs text-neutral-500">Still owed</p>
              <p className="text-lg font-semibold text-red-700">{nairaShort(total.outstanding)}</p>
              <p className="text-xs text-neutral-500">{naira(total.outstanding)}</p>
            </div>
            <div className={`${tile} space-y-1`}>
              <p className="text-xs text-neutral-500">Overdue</p>
              <p className={`text-lg font-semibold ${overdue.planned > 0 && overdue.students > 0 ? "text-amber-700" : "text-green-700"}`}>
                {overdue.planned > 0 ? nairaShort(overdue.amount) : "No plan"}
              </p>
              <p className="text-xs text-neutral-500">
                {overdue.planned > 0 ? `${overdue.students} student${overdue.students === 1 ? "" : "s"} behind plan` : "Installments not set"}
              </p>
            </div>
          </section>
        </>
      )}

      {byMethod.length > 0 && (
        <section className={`${card} space-y-2`}>
          <h2 className="text-base font-semibold">How parents paid</h2>
          <ul className="divide-y divide-neutral-100 text-sm">
            {byMethod.map((m) => (
              <li key={m.method} className="flex justify-between py-1.5">
                <span>{METHOD_LABEL[m.method] ?? m.method}</span>
                <span className="font-medium">{naira(m.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {classes.length > 0 && total.expected > 0 && (
        <section className={`${card} space-y-2`}>
          <h2 className="text-base font-semibold">By class</h2>
          <ul className="divide-y divide-neutral-100 text-sm">
            {classes.map((cl) => {
              const pct = cl.expected > 0 ? Math.round((cl.received / cl.expected) * 100) : 0;
              return (
                <li key={cl.id} className="space-y-1 py-2">
                  <div className="flex justify-between gap-3">
                    <span className="font-medium">{cl.name}</span>
                    <span className="text-neutral-500">{pct}% paid</span>
                  </div>
                  <Progress percent={pct} label={`${cl.name} paid`} />
                  <p className="text-xs text-neutral-500">
                    {naira(cl.received)} of {naira(cl.expected)} · owing {naira(cl.outstanding)}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className={`${card} space-y-3`}>
        <h2 className="text-base font-semibold">{q ? "Search results" : "Who owes most"}</h2>
        <form method="get" className="flex gap-2">
          <input type="hidden" name="term" value={term.id} />
          <input name="q" defaultValue={q} placeholder="Find a student by name or admission no." aria-label="Find a student" className={input} />
          <button className={btnPrimary}>Find</button>
        </form>
        {people.length === 0 ? (
          <p className="text-sm text-neutral-500">{q ? "No student matches that." : "Nobody owes anything this term."}</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {people.map((s) => (
              <li key={s.id}>
                <Link href={`/fees/student/${s.id}?term=${term.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-neutral-50">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{s.full_name}</span>
                    <span className="text-xs text-neutral-500">
                      {s.class_name ?? "No class"} · {s.admission_no}
                    </span>
                  </span>
                  <span className={`${badge} shrink-0 ${s.balance > 0 ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>
                    {s.balance > 0 ? naira(s.balance) : "Paid"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {recent.length > 0 && (
        <section className={`${card} space-y-2`}>
          <h2 className="text-base font-semibold">Recent payments</h2>
          <ul className="divide-y divide-neutral-100 text-sm">
            {recent.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate">{p.student}</span>
                  <span className="text-xs text-neutral-500">{p.when}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-medium">{naira(p.amount)}</span>
                  {p.receipt_no && (
                    <Link href={`/fees/receipt/${p.id}`} className="text-xs underline">
                      {p.receipt_no}
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

async function ParentFees({ userId, schoolId }: { userId: string; schoolId: string }) {
  const kids = await withTenant(schoolId, async (c) => {
    const r = await c.query<{ id: string; full_name: string; class_name: string | null; term_id: string; term: string; session: string; balance: number; is_current: boolean }>(
      `select s.id, s.full_name, cl.name as class_name, t.id as term_id, t.name as term, a.name as session, b.balance::float8 as balance, t.is_current
       from student_guardians g
       join students s on s.id = g.student_id and s.school_id = g.school_id
       left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
       left join fee_balances b on b.student_id = s.id
       left join terms t on t.id = b.term_id and t.school_id = b.school_id
       left join academic_sessions a on a.id = t.session_id and a.school_id = t.school_id
       where g.parent_id = $1
       order by s.full_name, a.name desc, t.name desc`,
      [userId]
    );
    const by = new Map<string, { id: string; full_name: string; class_name: string | null; rows: { termId: string; label: string; balance: number; current: boolean }[] }>();
    for (const x of r.rows) {
      const k = by.get(x.id) ?? { id: x.id, full_name: x.full_name, class_name: x.class_name, rows: [] };
      if (x.term_id) k.rows.push({ termId: x.term_id, label: `${x.term}, ${x.session}`, balance: x.balance, current: x.is_current });
      by.set(x.id, k);
    }
    return [...by.values()];
  });

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Fees</h1>
      {kids.length === 0 ? (
        <div className={`${card} text-sm text-neutral-600`}>No child is linked to your account yet. Please ask the school office.</div>
      ) : (
        kids.map((k) => (
          <section key={k.id} className={`${card} space-y-3`}>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 truncate font-medium">{k.full_name}</p>
              {k.class_name && <span className={badge}>{k.class_name}</span>}
            </div>
            {k.rows.length === 0 ? (
              <p className="text-sm text-neutral-500">No fees have been set for your child yet.</p>
            ) : (
              <ul className="divide-y divide-neutral-100">
                {k.rows.map((r) => (
                  <li key={r.termId}>
                    <Link href={`/fees/student/${k.id}?term=${r.termId}`} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="text-sm">{r.label}</span>
                      <span className={`${badge} ${r.balance > 0 ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>
                        {r.balance > 0 ? `${naira(r.balance)} owed` : "Paid"}
                      </span>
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
