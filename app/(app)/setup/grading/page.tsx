import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import ActionForm from "@/components/ActionForm";
import { btnDanger, btnPrimary, btnSecondary, card, input, label } from "@/lib/ui";
import { loadBands, loadComponents } from "@/lib/results";
import { addBand, addComponent, deleteBand, deleteComponent, useDefaults } from "./actions";

export default async function GradingPage() {
  const user = await requireUser("proprietor", "admin");
  const { components, bands } = await withTenant(user.schoolId, async (c) => ({
    components: await loadComponents(c),
    bands: await loadBands(c),
  }));
  const total = components.reduce((a, x) => a + x.max, 0);

  return (
    <>
      <div>
        <Link href="/setup" className="text-sm text-neutral-500 underline">
          ← Setup
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Grading</h1>
        <p className="text-sm text-neutral-500">How scores are broken down and how grades are given.</p>
      </div>

      {components.length === 0 && bands.length === 0 && (
        <div className={`${card} space-y-3`}>
          <p className="text-sm text-neutral-700">
            Start with the usual setup: CA 1 (20), CA 2 (20) and Exam (60), graded A to F. You can edit it afterwards.
          </p>
          <ActionForm action={useDefaults}>
            <button className={btnPrimary}>Use the standard setup</button>
          </ActionForm>
        </div>
      )}

      <section className={`${card} space-y-4`}>
        <div>
          <h2 className="text-base font-semibold">Assessments</h2>
          <p className="text-sm text-neutral-500">These columns appear when teachers enter scores.</p>
        </div>
        {components.length > 0 && (
          <ul className="divide-y divide-neutral-100">
            {components.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  {k.name} <span className="text-sm text-neutral-500">out of {k.max}</span>
                </span>
                <ActionForm action={deleteComponent} confirm={`Delete ${k.name}?`}>
                  <input type="hidden" name="id" value={k.id} />
                  <button className={btnDanger}>Delete</button>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
        {components.length > 0 && total !== 100 && (
          <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            These add up to {total}, not 100. Grades are worked out as a percentage of {total}, so that still works, but most schools use 100.
          </p>
        )}
        <ActionForm action={addComponent} resetOnSuccess className="flex flex-wrap items-end gap-2">
          <label className={label}>
            Name
            <input name="name" placeholder="CA 1" className={`${input} mt-1`} />
          </label>
          <label className={label}>
            Out of
            <input name="max" inputMode="decimal" placeholder="20" className={`${input} mt-1 w-24`} />
          </label>
          <button className={btnSecondary}>Add</button>
        </ActionForm>
      </section>

      <section className={`${card} space-y-4`}>
        <div>
          <h2 className="text-base font-semibold">Grade scale</h2>
          <p className="text-sm text-neutral-500">Based on a subject&apos;s total as a percentage.</p>
        </div>
        {bands.length > 0 && (
          <ul className="divide-y divide-neutral-100">
            {bands.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <span className="font-semibold">{b.grade}</span>{" "}
                  <span className="text-sm text-neutral-500">
                    {b.min} to {b.max}
                    {b.remark ? ` · ${b.remark}` : ""}
                  </span>
                </span>
                <ActionForm action={deleteBand} confirm={`Delete grade ${b.grade}?`}>
                  <input type="hidden" name="id" value={b.id} />
                  <button className={btnDanger}>Delete</button>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={addBand} resetOnSuccess className="flex flex-wrap items-end gap-2">
          <label className={label}>
            From
            <input name="min" inputMode="decimal" placeholder="70" className={`${input} mt-1 w-20`} />
          </label>
          <label className={label}>
            To
            <input name="max" inputMode="decimal" placeholder="100" className={`${input} mt-1 w-20`} />
          </label>
          <label className={label}>
            Grade
            <input name="grade" placeholder="A" className={`${input} mt-1 w-20`} />
          </label>
          <label className={label}>
            Remark
            <input name="remark" placeholder="Excellent" className={`${input} mt-1 w-36`} />
          </label>
          <button className={btnSecondary}>Add</button>
        </ActionForm>
      </section>
    </>
  );
}
