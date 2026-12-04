import { BRAND_NAME } from "@/lib/brand";

// App mark: a white "O" ring with a gold "X" through its centre. Same artwork as /icons/logo.svg.
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label={BRAND_NAME} className="shrink-0">
      <rect width="512" height="512" rx="112" fill="#14284b" />
      <circle cx="256" cy="256" r="150" fill="none" stroke="#fff" strokeWidth="34"/><path d="M176 176L336 336M336 176L176 336" stroke="#14284b" strokeWidth="84" strokeLinecap="round"/><path d="M176 176L336 336M336 176L176 336" stroke="#c9a227" strokeWidth="48" strokeLinecap="round"/>
    </svg>
  );
}

// Wordmark: "Omowe" in navy serif, the "X" in gold, with a thin gold rule beneath.
export function Wordmark({ className = "text-2xl", onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <span className={`inline-flex flex-col leading-none ${className}`} aria-label={BRAND_NAME}>
      <span className={`font-[family-name:var(--font-playfair)] font-semibold tracking-tight ${onDark ? "text-white" : "text-brand-700"}`}>
        Omowe<span className="text-accent">X</span>
      </span>
      <span className="mt-1 h-[2px] w-full rounded-full bg-accent" />
    </span>
  );
}

export default LogoMark;
