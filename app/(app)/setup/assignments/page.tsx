import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { first, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import { btnPrimary, card, input, label } from "@/lib/ui";
import { saveClassTeaching } from "./actions";

type Opt = { id: string; name: string };

export default async function AssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin");
  const sp = await searchParams;
  const wanted = first(sp.class);

  const data = await withTenant(user.schoolId, async (c) => {
    const classes = (await c.query<Opt>("select id, name from classes order by name")).rows;
    const selected = classes.find((x) => x.id === wanted && UUID_RE.test(wanted)) ?? classes[0] ?? null;
    if (!selected) return { classes, selected: null };

    const teachers = (
      await c.query<Opt & { role: string }>(
        `select id, full_name as name, role from users
         where is_active and role in ('proprietor', 'admin', 'teacher') order by full_name`
      )
    ).rows;
    const subjects = (await c.query<Opt>("select id, name from subjects order by name")).rows;
    const current = (
      await c.query<{ subject_id: string; teacher_id: string | null }>(
        "select subject_id, teacher_id from class_subjects where class_id = $1",
        [selected.id]
      )
    ).rows;
    const form = (await c.query<{ teacher_id: string | null }>("select teacher_id from classes where id = $1", [selected.id]))
      .rows[0];
    return { classes, selected, teachers, subjects, current, formTeacher: form?.teacher_id ?? null };
  });

  if (!data.selected) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Teachers and subjects</h1>
        <div className={`${card} text-sm text-neutral-600`}>
          Add your classes first on the <Link href="/setup" className="underline">Setup</Link> page.
        </div>
      </>
    );
  }

  const { classes, selected, teachers, subjects, current, formTeacher } = data as Required<typeof data> & {
    selected: Opt;
  };
  const byId = new Map(current.map((x) => [x.subject_id, x.teacher_id]));

  return (
    <>
      <div>
        <Link href="/setup" className="text-sm text-neutral-500 underline">
          Back to Setup
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Teachers and subjects</h1>
        <p className="text-sm text-neutral-500">Choose each class&apos;s form teacher and who teaches what.</p>
      </div>

      <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1" aria-label="Classes">
        {classes.map((c) => (
          <Link
            key={c.id}
            href={`/setup/assignments?class=${c.id}`}
            aria-current={c.id === selected.id ? "page" : undefined}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${
              c.id === selected.id ? "bg-brand-700 text-white" : "border border-neutral-300 bg-white hover:bg-neutral-100"
            }`}
          >
            {c.name}
          </Link>
        ))}
      </nav>

      {/* key = class id, so switching class starts a fresh form with that class's saved values */}
      <ActionForm key={selected.id} action={saveClassTeaching} className={`${card} space-y-5`}>
        <input type="hidden" name="class_id" value={selected.id} />

        <label className={label}>
          Form teacher for {selected.name}
          <select name="form_teacher_id" defaultValue={formTeacher ?? ""} className={`${input} mt-1`}>
            <option value="">None yet</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        {subjects.length === 0 ? (
          <p className="text-sm text-neutral-500">
            No subjects yet. Add them on the <Link href="/setup" className="underline">Setup</Link> page.
          </p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium">Subjects this class offers</p>
            <ul className="divide-y divide-neutral-100">
              {subjects.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 py-2">
                  <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                    <input type="checkbox" name={`offer_${s.id}`} defaultChecked={byId.has(s.id)} className="h-4 w-4" />
                    <span className="truncate">{s.name}</span>
                  </label>
                  <select
                    name={`teacher_${s.id}`}
                    defaultValue={byId.get(s.id) ?? ""}
                    aria-label={`Teacher for ${s.name}`}
                    className={`${input} w-full py-1.5 text-sm sm:w-56`}
                  >
                    <option value="">No teacher yet</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          </div>
        )}

        <button className={btnPrimary}>Save</button>
      </ActionForm>
    </>
  );
}
