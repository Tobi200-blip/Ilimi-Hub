"use client";
import ActionForm from "@/components/ActionForm";
import { btnPrimary } from "@/lib/ui";
import { saveAttendance } from "@/app/(app)/attendance/actions";

type Status = "present" | "absent" | "late";
type Stu = { id: string; full_name: string; admission_no: string; status: Status | null };

const OPTIONS = [
  { value: "present", label: "Present", on: "peer-checked:border-green-600 peer-checked:bg-green-600 peer-checked:text-white" },
  { value: "absent", label: "Absent", on: "peer-checked:border-red-600 peer-checked:bg-red-600 peer-checked:text-white" },
  { value: "late", label: "Late", on: "peer-checked:border-amber-500 peer-checked:bg-amber-500 peer-checked:text-white" },
] as const;

const WORD: Record<Status, string> = { present: "Present", absent: "Absent", late: "Late" };

// The register, plus a "check before you send" step: parents are alerted once, so a wrong tap must be caught here.
export default function RegisterForm({
  classId,
  className,
  date,
  dateLabel,
  students,
}: {
  classId: string;
  className: string;
  date: string;
  dateLabel: string;
  students: Stu[];
}) {
  function review(fd: FormData) {
    const now = students.map((s) => ({ ...s, now: (fd.get(`s_${s.id}`) as Status) ?? "present" }));
    const absent = now.filter((s) => s.now === "absent");
    const late = now.filter((s) => s.now === "late");
    const present = now.filter((s) => s.now === "present");
    // Children whose parents were already alerted for a different status last time.
    const changed = now.filter((s) => s.status && s.status !== s.now);
    const names = (xs: { full_name: string }[]) => xs.map((x) => x.full_name).join(", ");

    return {
      title: `Send ${className} register for ${dateLabel}?`,
      confirmLabel: "Yes, save and alert parents",
      body: (
        <div className="space-y-3">
          <p className="font-medium text-neutral-900">
            {present.length} present · {absent.length} absent · {late.length} late
          </p>
          {absent.length > 0 && (
            <p>
              <span className="font-semibold text-red-700">Absent ({absent.length}):</span> {names(absent)}
            </p>
          )}
          {late.length > 0 && (
            <p>
              <span className="font-semibold text-amber-700">Late ({late.length}):</span> {names(late)}
            </p>
          )}
          {absent.length + late.length === 0 && <p>Everyone is marked present, so no alerts will be sent.</p>}
          {changed.length > 0 && (
            <div className="rounded-lg bg-amber-50 p-3 text-amber-900">
              <p className="font-medium">Changed from the saved register:</p>
              <ul className="mt-1 list-disc pl-5">
                {changed.map((s) => (
                  <li key={s.id}>
                    {s.full_name}: {WORD[s.status as Status]} → {WORD[s.now]}
                  </li>
                ))}
              </ul>
              <p className="mt-1">Parents who were already alerted are not alerted again, and an alert can&apos;t be taken back.</p>
            </div>
          )}
          {absent.length + late.length > 0 && (
            <p className="text-neutral-600">
              Parents of absent and late children get an alert once. Please check the names above before you confirm.
            </p>
          )}
        </div>
      ),
    };
  }

  return (
    <ActionForm key={`${classId}-${date}`} action={saveAttendance} review={review} className="space-y-4">
      <input type="hidden" name="class_id" value={classId} />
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
                    className={`block min-w-[3.6rem] rounded-md border border-neutral-300 px-2.5 py-2 text-center text-sm font-medium text-neutral-700 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-600 ${o.on}`}
                  >
                    {o.label}
                  </span>
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <button className={`${btnPrimary} w-full py-3`}>Review and save</button>
    </ActionForm>
  );
}
