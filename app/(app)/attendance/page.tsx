import Link from "next/link";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { addDays, lagosToday, prettyDate, weekday } from "@/lib/dates";
import { first, isValidDate, UUID_RE } from "@/lib/form";
import ActionForm from "@/components/ActionForm";
import { btnPrimary, btnSecondary, card, input, label } from "@/lib/ui";
import { saveAttendance } from "./actions";

type Opt = { id: string; name: string };
type Stu = { id: string; full_name: string; admission_no: string; status: string | null };

const OPTIONS = [
  { value: "present", label: "Present", on: "peer-checked:border-green-600 peer-checked:bg-green-600 peer-checked:text-white" },
  { value: "absent", label: "Absent", on: "peer-checked:border-red-600 peer-checked:bg-red-600 peer-checked:text-white" },
  { value: "late", label: "Late", on: "peer-checked:border-amber-500 peer-checked:bg-amber-500 peer-checked:text-white" },
] as const;

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("proprietor", "admin", "teacher");
  const isAdmin = user.role !== "teacher";
  const sp = await searchParams;
  const today = lagosToday();

  const askedDate = first(sp.date);
  const date = isAdmin && isValidDate(askedDate) && askedDate <= today && askedDate >= addDays(today, -400) ? askedDate : today;
  const askedClass = first(sp.class);

  const data = await withTenant(user.schoolId, async (c) => {
    const classes = (
      await c.query<Opt>(
        isAdmin
          ? "select id, name from classes order by name"
          : "select id, name from classes where teacher_id = $1 order by name",
        isAdmin ? [] : [user.userId]
      )
    ).rows;
    const selected = classes.find((x) => UUID_RE.test(askedClass) && x.id === askedClass) ?? classes[0] ?? null;
    if (!selected) return { classes, selected: null, students: [] as Stu[] };

    const students = (
      await c.query<Stu>(
        `select s.id, s.full_name, s.admission_no, a.status
         from students s left join student_attendance a on a.student_id = s.id and a.date = $2
         where s.class_id = $1 and s.status = 'active'
         order by s.full_name`,
        [selected.id, date]
      )
    ).rows;
    return { classes, selected, students };
  });

  if (!data.selected) {
    return (
      <>
        <h1 className="text-xl font-semibold">Attendance</h1>
        <div className={`${card} text-sm text-neutral-600`}>
          {isAdmin ? (
            <>
              Add your classes first on the{" "}
              <Link href="/setup" className="underline">
                Setup
              </Link>{" "}
              page.
            </>
          ) : (
            "You aren't the form teacher of any class yet. Ask your admin to assign you under Setup, then Teachers."
          )}
        </div>
      </>
    );
  }

  const { classes, selected, students } = data;
  const taken = students.some((s) => s.status);
  const isWeekend = [0, 6].includes(weekday(date));

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold">Attendance</h1>
        <p className="text-sm text-neutral-500">
          {prettyDate(date)}
          {date === today ? " (today)" : ""}
        </p>
      </div>

      {classes.length > 1 && (
        <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1" aria-label="Classes">
          {classes.map((c) => (
            <Link
              key={c.id}
              href={`/attendance?class=${c.id}${date !== today ? `&date=${date}` : ""}`}
              aria-current={c.id === selected.id ? "page" : undefined}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${
                c.id === selected.id ? "bg-brand-700 text-white" : "border border-neutral-300 bg-white hover:bg-neutral-100"
              }`}
            >
              {c.name}
            </Link>
          ))}
        </nav>
      )}

      {isAdmin && (
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="class" value={selected.id} />
          <label className={label}>
            Date
            <input type="date" name="date" defaultValue={date} max={today} className={`${input} mt-1`} />
          </label>
          <button className={btnSecondary}>Go</button>
        </form>
      )}

      {isWeekend && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">This date is a weekend.</div>
      )}

      <section className={`${card} space-y-4`}>
        <div>
          <h2 className="font-semibold">{selected.name}</h2>
          <p className="text-sm text-neutral-500">
            {students.length} active student{students.length === 1 ? "" : "s"}
            {taken ? " · register already taken, you can change it" : " · everyone starts as present"}
          </p>
        </div>

        {students.length === 0 ? (
          <p className="text-sm text-neutral-500">
            No active students in this class yet. Add them on the{" "}
            <Link href="/students" className="underline">
              Students
            </Link>{" "}
            page.
          </p>
        ) : (
          <ActionForm key={`${selected.id}-${date}`} action={saveAttendance} className="space-y-4">
            <input type="hidden" name="class_id" value={selected.id} />
            <input type="hidden" name="date" value={date} />
            <ul className="divide-y divide-neutral-100">
              {students.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate font-medium">{s.full_name}</p>
                    <p className="truncate text-xs text-neutral-500">{s.admission_no}</p>
                  </div>
                  <div className="flex gap-1" role="radiogroup" aria-label={`Attendance for ${s.full_name}`}>
                    {OPTIONS.map((o) => (
                      <label key={o.value} className="cursor-pointer">
                        <input
                          type="radio"
                          name={`s_${s.id}`}
                          value={o.value}
                          defaultChecked={(s.status ?? "present") === o.value}
                          className="peer sr-only"
                        />
                        <span
                          className={`block min-w-[3.6rem] rounded-lg border border-neutral-300 px-2.5 py-2 text-center text-sm font-medium text-neutral-700 peer-focus-visible:ring-2 peer-focus-visible:ring-black ${o.on}`}
                        >
                          {o.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <button className={btnPrimary}>Save register</button>
          </ActionForm>
        )}
      </section>
    </>
  );
}
