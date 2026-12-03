import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import { btnDanger, btnPrimary, btnSecondary, card, input, label } from "@/lib/ui";
import { naira } from "@/lib/dates";
import { loadTerms } from "@/lib/results";
import { addFeeItem, copyFees, deleteFeeItem } from "./actions";

type Item = { id: string; name: string; amount: string; class_id: string | null; class_name: string | null };

export default async function FeeSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin");
  const askedTerm = first((await searchParams).term);

  const data = await withTenant(user.schoolId, async (c) => {
    const terms = await loadTerms(c);
    const term = terms.find((t) => UUID_RE.test(askedTerm) && t.id === askedTerm) ?? terms.find((t) => t.is_current) ?? terms[0] ?? null;
    const classes = (await c.query<{ id: string; name: string }>("select id, name from classes order by name")).rows;
    const items = term
      ? (
          await c.query<Item>(
            `select f.id, f.name, f.amount::text, f.class_id, cl.name as class_name
             from fee_items f left join classes cl on cl.id = f.class_id and cl.school_id = f.school_id
             where f.term_id = $1 order by cl.name nulls first, f.name`,
            [term.id]
          )
        ).rows
      : [];
    return { terms, term, classes, items };
  });
  const { terms, term, classes, items } = data;

  // What one student in each class will be charged: everyone's fees plus their class's fees.
  const common = items.filter((i) => !i.class_id).reduce((a, i) => a + Number(i.amount), 0);
  const perClass = classes.map((cl) => ({
    ...cl,
    total: common + items.filter((i) => i.class_id === cl.id).reduce((a, i) => a + Number(i.amount), 0),
  }));
  const groups = [{ key: "all", title: "All classes", rows: items.filter((i) => !i.class_id) }, ...classes.map((cl) => ({ key: cl.id, title: cl.name, rows: items.filter((i) => i.class_id === cl.id) })).filter((g) => g.rows.length > 0)];

  return (
    <>
      <div>
        <Link href="/fees" className="text-sm text-neutral-500 underline">
          ← Fees
        </Link>
        <h1 className="mt-1 text-xl font-semibold">Fee setup</h1>
        <p className="text-sm text-neutral-500">{term ? `${term.name}, ${term.session}` : "Add a term under Setup first."}</p>
      </div>

      {term && (
        <>
          {terms.length > 1 && (
            <form method="get" className="flex flex-wrap items-end gap-2">
              <select name="term" defaultValue={term.id} aria-label="Term" className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}, {t.session}
                  </option>
                ))}
              </select>
              <button className={btnSecondary}>Show</button>
            </form>
          )}

          <section className={`${card} space-y-4`}>
            <div>
              <h2 className="font-semibold">Fees this term</h2>
              <p className="text-sm text-neutral-500">A fee for &quot;All classes&quot; is charged to every student. A class fee is only charged to that class.</p>
            </div>
            {items.length === 0 ? (
              <p className="text-sm text-neutral-500">No fees yet. Add your first one below.</p>
            ) : (
              groups.map((g) => (
                <div key={g.key} className="space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{g.title}</h3>
                  <ul className="divide-y divide-neutral-100">
                    {g.rows.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                        <span className="min-w-0">
                          <span className="truncate">{i.name}</span> <span className="font-medium">{naira(i.amount)}</span>
                        </span>
                        <ActionForm action={deleteFeeItem} confirm={`Remove ${i.name}? Balances for ${g.title === "All classes" ? "every student" : g.title} will change.`}>
                          <input type="hidden" name="id" value={i.id} />
                          <button className={btnDanger}>Remove</button>
                        </ActionForm>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}

            <ActionForm action={addFeeItem} resetOnSuccess className="space-y-3 border-t border-neutral-100 pt-4">
              <input type="hidden" name="term_id" value={term.id} />
              <p className="text-sm font-medium">Add a fee</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className={label}>
                  Name
                  <input name="name" placeholder="Tuition" className={`${input} mt-1`} />
                </label>
                <label className={label}>
                  Amount (₦)
                  <input name="amount" inputMode="decimal" placeholder="150000" className={`${input} mt-1`} />
                </label>
                <label className={label}>
                  Charged to
                  <select name="class_id" className={`${input} mt-1`} defaultValue="">
                    <option value="">All classes</option>
                    {classes.map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button className={btnPrimary}>Add fee</button>
            </ActionForm>
          </section>

          {items.length > 0 && classes.length > 0 && (
            <section className={`${card} space-y-2`}>
              <h2 className="font-semibold">What each student pays</h2>
              <ul className="divide-y divide-neutral-100 text-sm">
                {perClass.map((cl) => (
                  <li key={cl.id} className="flex justify-between py-1.5">
                    <span>{cl.name}</span>
                    <span className="font-medium">{naira(cl.total)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {terms.length > 1 && (
            <section className={`${card} space-y-3`}>
              <h2 className="font-semibold">Copy from another term</h2>
              <ActionForm action={copyFees} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="term_id" value={term.id} />
                <select name="from_term_id" aria-label="Copy from" className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm" defaultValue="">
                  <option value="" disabled>
                    Choose a term
                  </option>
                  {terms
                    .filter((t) => t.id !== term.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}, {t.session}
                      </option>
                    ))}
                </select>
                <button className={btnSecondary}>Copy fees</button>
              </ActionForm>
            </section>
          )}
        </>
      )}
    </>
  );
}
