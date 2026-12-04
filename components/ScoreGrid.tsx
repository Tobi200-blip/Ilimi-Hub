"use client";
import { useRef, useState } from "react";

type Comp = { id: string; name: string; max: number | string };
type Row = { id: string; full_name: string; published: boolean; scores: Record<string, number> };

/**
 * Score entry as a mark sheet: the headings (CA1, CA2, Exam...) appear once, students go down the side.
 * Totals update as you type, a score above its maximum turns red, and Enter moves to the next box, then on to the next student.
 */
export default function ScoreGrid({ components, rows, isAdmin }: { components: Comp[]; rows: Row[]; isAdmin: boolean }) {
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {};
    for (const r of rows) for (const k of components) o[`${r.id}_${k.id}`] = r.scores[k.id] !== undefined ? String(r.scores[k.id]) : "";
    return o;
  });
  const table = useRef<HTMLTableElement>(null);

  const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));
  const maxTotal = components.reduce((a, k) => a + Number(k.max), 0);

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    // Row by row: next box in this student's row, then the first box of the next student.
    const boxes = Array.from(table.current?.querySelectorAll<HTMLInputElement>("input:not(:disabled)") ?? []);
    const next = boxes[boxes.indexOf(e.currentTarget) + 1];
    if (next) {
      next.focus();
      next.select();
    }
  }

  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table ref={table} className="w-full min-w-[19rem] border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-left text-xs text-neutral-500">
            <th className="sticky left-0 z-10 bg-white py-2 pr-2 font-medium">Student</th>
            {components.map((k) => (
              <th key={k.id} className="px-1 py-2 text-center font-medium">
                {k.name}
                <span className="block font-normal text-neutral-400">/ {k.max}</span>
              </th>
            ))}
            <th className="pl-2 py-2 text-center font-medium">
              Total
              <span className="block font-normal text-neutral-400">/ {maxTotal}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const locked = s.published && !isAdmin;
            const parts = components.map((k) => num(vals[`${s.id}_${k.id}`]));
            const any = parts.some((x) => x !== null);
            const total = parts.reduce<number>((a, x) => a + (x ?? 0), 0);
            return (
              <tr key={s.id} className="group">
                <th scope="row" className="sticky left-0 z-10 max-w-[8.5rem] border-t border-neutral-100 bg-white py-2 pr-2 text-left font-bold text-neutral-900">
                  <span className="block truncate">{s.full_name}</span>
                  {s.published && <span className="text-[11px] font-normal text-green-700">Published</span>}
                </th>
                {components.map((k) => {
                  const v = vals[`${s.id}_${k.id}`];
                  const n = num(v);
                  const bad = (v.trim() !== "" && n === null) || (n !== null && (n < 0 || n > Number(k.max)));
                  return (
                    <td key={k.id} className="border-t border-neutral-100 px-1 py-1.5">
                      <input
                        name={`sc_${s.id}_${k.id}`}
                        value={v}
                        onChange={(e) => setVals((p) => ({ ...p, [`${s.id}_${k.id}`]: e.target.value }))}
                        onKeyDown={onKey}
                        inputMode="decimal"
                        enterKeyHint="next"
                        autoComplete="off"
                        disabled={locked}
                        aria-label={`${s.full_name} ${k.name}`}
                        aria-invalid={bad || undefined}
                        className={`w-full min-w-[3.25rem] rounded-md border bg-white px-1 py-2 text-center text-base outline-none focus:ring-1 disabled:bg-neutral-50 disabled:text-neutral-400 ${
                          bad ? "border-red-500 text-red-700 focus:border-red-600 focus:ring-red-600" : "border-neutral-300 focus:border-brand-600 focus:ring-brand-600"
                        }`}
                      />
                    </td>
                  );
                })}
                <td className="border-t border-neutral-100 pl-2 text-center font-semibold text-brand-700">{any ? Math.round(total * 10) / 10 : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
