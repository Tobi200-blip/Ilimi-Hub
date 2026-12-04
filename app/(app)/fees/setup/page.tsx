import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import { btnDanger, btnPrimary, btnSecondary, card, input, label } from "@/lib/ui";
import { naira } from "@/lib/dates";
import { loadTerms } from "@/lib/results";
import { addFeeItem, copyFees, deleteFeeItem, saveFeeSettings, saveInstallments } from "./actions";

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
    const plan = term
      ? (await c.query<{ label: string; percent: string; due: string }>("select label, percent::text, due_on::text as due from fee_installments where term_id = $1 order by seq", [term.id])).rows
      : [];
    const settings = (await c.query<{ reminders_enabled: boolean; reminder_gap_days: number; hold_results_until_cleared: boolean }>("select reminders_enabled, reminder_gap_days, hold_results_until_cleared from fee_settings")).rows[0] ?? {
      reminders_enabled: true,
      reminder_gap_days: 7,
      hold_results_until_cleared: false,
    };
    return { terms, term, classes, items, plan, settings };
  });
  const { terms, term, classes, items, plan, settings } = data;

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
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Fee setup</h1>
        <p className="text-sm text-neutral-500">{term ? `${term.name}, ${term.session}` : "Add a term under Setup first."}</p>
      </div>

      {term && (
        <>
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

          <section className={`${card} space-y-4`}>
            <div>
              <h2 className="text-base font-semibold">Fees this term</h2>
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
              <h2 className="text-base font-semibold">What each student pays</h2>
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

          <section className={`${card} space-y-3`}>
            <div>
              <h2 className="text-base font-semibold">Installments</h2>
              <p className="text-sm text-neutral-500">
                Split the term&apos;s fees into parts, for example 40% at resumption, 30% at midterm, 30% later. The percentages must add up to 100. A student who has paid less than the parts already due is
                &quot;overdue&quot; and their parents get reminders. Leave every row empty for no plan.
              </p>
            </div>
            <ActionForm action={saveInstallments} className="space-y-3" key={plan.map((p) => p.label + p.percent + p.due).join("|")}>
              <input type="hidden" name="term_id" value={term.id} />
              <div className="space-y-2">
                {Array.from({ length: Math.max(3, Math.min(6, plan.length + 1)) }, (_, i) => i + 1).map((n) => (
                  <div key={n} className="grid grid-cols-[1fr_5rem_9rem] gap-2">
                    <input name={`label_${n}`} aria-label={`Part ${n} name`} placeholder={["Resumption", "Midterm", "Final part"][n - 1] ?? "Name"} defaultValue={plan[n - 1]?.label ?? ""} className={input} />
                    <input name={`percent_${n}`} aria-label={`Part ${n} percent`} inputMode="decimal" placeholder="%" defaultValue={plan[n - 1] ? String(Number(plan[n - 1].percent)) : ""} className={input} />
                    <input name={`due_${n}`} aria-label={`Part ${n} due date`} type="date" defaultValue={plan[n - 1]?.due ?? ""} className={input} />
                  </div>
                ))}
              </div>
              <button className={btnPrimary}>Save installments</button>
            </ActionForm>
          </section>

          <section className={`${card} space-y-3`}>
            <h2 className="text-base font-semibold">Fee rules</h2>
            <ActionForm action={saveFeeSettings} className="space-y-3" key={`${settings.reminders_enabled}${settings.reminder_gap_days}${settings.hold_results_until_cleared}`}>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="reminders_enabled" defaultChecked={settings.reminders_enabled} className="mt-1" />
                <span>Send fee reminders to parents of students who are overdue. Reminders go out each morning.</span>
              </label>
              <label className={label}>
                Days between reminders for the same student
                <input name="gap_days" inputMode="numeric" defaultValue={settings.reminder_gap_days} className={`${input} mt-1 max-w-24`} />
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="hold_results" defaultChecked={settings.hold_results_until_cleared} className="mt-1" />
                <span>Hold report cards from parents until the term&apos;s fees are cleared. Off unless you choose it.</span>
              </label>
              <button className={btnPrimary}>Save rules</button>
            </ActionForm>
          </section>

          {terms.length > 1 && (
            <section className={`${card} space-y-3`}>
              <h2 className="text-base font-semibold">Copy from another term</h2>
              <ActionForm action={copyFees} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="term_id" value={term.id} />
                <select name="from_term_id" aria-label="Copy from" className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm" defaultValue="">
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
