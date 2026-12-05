"use client";
import { useRef, useState } from "react";

type Comp = { id: string; name: string; max: number | string };
type Row = {
  id: string;
  full_name: string;
  admission_no: string;
  published: boolean;
  scores: Record<string, number>;
};

/** Keyboard-friendly mark sheet. Scores update the row total as the teacher types. */
export default function ScoreGrid({
  components,
  rows,
  isAdmin,
}: {
  components: Comp[];
  rows: Row[];
  isAdmin: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const row of rows) {
      for (const component of components) {
        initial[`${row.id}_${component.id}`] =
          row.scores[component.id] !== undefined ? String(row.scores[component.id]) : "";
      }
    }
    return initial;
  });
  const table = useRef<HTMLTableElement>(null);
  const maxTotal = components.reduce((sum, component) => sum + Number(component.max), 0);

  const numberValue = (value: string) =>
    value.trim() === "" || Number.isNaN(Number(value)) ? null : Number(value);

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = Array.from(
      table.current?.querySelectorAll<HTMLInputElement>('input:not(:disabled)') ?? []
    );
    const next = inputs[inputs.indexOf(event.currentTarget) + 1];
    if (next) {
      next.focus();
      next.select();
    }
  }

  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table
        ref={table}
        className="w-full min-w-[650px] border-separate border-spacing-0 text-xs"
        aria-label="Student assessment scores"
      >
        <thead>
          <tr className="bg-[#eef1f6] text-left text-[#718096]">
            <th className="sticky left-0 z-10 min-w-[170px] rounded-l-md bg-[#eef1f6] px-3 py-3 font-semibold sm:min-w-[210px]">
              Student name
            </th>
            <th className="min-w-[125px] px-3 py-3 font-medium">Admission no.</th>
            {components.map((component) => (
              <th key={component.id} className="min-w-[92px] px-2 py-3 text-center font-medium">
                {component.name}
                <span className="mt-0.5 block text-[10px] font-normal text-[#94a3b8]">/ {component.max}</span>
              </th>
            ))}
            <th className="min-w-[90px] rounded-r-md px-2 py-3 text-center font-semibold">
              Total
              <span className="mt-0.5 block text-[10px] font-normal text-[#94a3b8]">/ {maxTotal}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((student, rowIndex) => {
            const locked = student.published && !isAdmin;
            const parts = components.map((component) =>
              numberValue(values[`${student.id}_${component.id}`] ?? "")
            );
            const hasAny = parts.some((part) => part !== null);
            const total = parts.reduce<number>((sum, part) => sum + (part ?? 0), 0);

            return (
              <tr key={student.id} className={rowIndex % 2 === 1 ? "bg-[#fafbfc]" : "bg-white"}>
                <th
                  scope="row"
                  className="sticky left-0 z-[1] max-w-[210px] border-b border-[#edf0f4] bg-inherit px-3 py-3 text-left font-semibold text-[#17243b]"
                >
                  <span className="block truncate">{student.full_name}</span>
                  {student.published && (
                    <span className="mt-0.5 inline-flex rounded-full bg-[#eaf5ef] px-1.5 py-0.5 text-[9px] font-medium text-[#2e7d62]">
                      Published
                    </span>
                  )}
                  {locked && <span className="sr-only">Scores locked because this result is published.</span>}
                </th>
                <td className="border-b border-[#edf0f4] px-3 py-2 text-[#718096]">{student.admission_no || "—"}</td>
                {components.map((component) => {
                  const key = `${student.id}_${component.id}`;
                  const value = values[key] ?? "";
                  const numeric = numberValue(value);
                  const invalid =
                    (value.trim() !== "" && numeric === null) ||
                    (numeric !== null && (numeric < 0 || numeric > Number(component.max)));

                  return (
                    <td key={component.id} className="border-b border-[#edf0f4] px-2 py-2">
                      <input
                        name={`sc_${student.id}_${component.id}`}
                        value={value}
                        onChange={(event) =>
                          setValues((previous) => ({ ...previous, [key]: event.target.value }))
                        }
                        onKeyDown={onKeyDown}
                        inputMode="decimal"
                        enterKeyHint="next"
                        autoComplete="off"
                        disabled={locked}
                        aria-label={`${student.full_name} ${component.name}`}
                        aria-invalid={invalid || undefined}
                        className={`w-full rounded-md border bg-white px-2 py-2 text-center text-sm outline-none focus:ring-1 disabled:bg-[#f3f5f8] disabled:text-[#94a3b8] ${
                          invalid
                            ? "border-red-500 text-red-700 focus:border-red-600 focus:ring-red-600"
                            : "border-[#d9e0e9] text-[#17243b] focus:border-[#14284b] focus:ring-[#14284b]"
                        }`}
                      />
                    </td>
                  );
                })}
                <td className="border-b border-[#edf0f4] px-2 py-2 text-center font-bold text-[#14284b]">
                  {hasAny ? Math.round(total * 10) / 10 : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
