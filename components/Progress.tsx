/** A thin progress bar. `onDark` is for use inside the navy hero card. */
export default function Progress({ percent, onDark = false, label }: { percent: number; onDark?: boolean; label: string }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(p)}
      aria-label={label}
      className={`h-2 w-full overflow-hidden rounded-full ${onDark ? "bg-white/25" : "bg-brand-50"}`}
    >
      <div className={`h-full rounded-full ${onDark ? "bg-accent" : "bg-brand-700"}`} style={{ width: `${p}%` }} />
    </div>
  );
}
