"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavIcon = "home" | "bell" | "students" | "attendance" | "results" | "staff" | "billing" | "setup" | "results";
type NavItem = { href: string; label: string; icon: NavIcon; badge?: number };

const PATHS: Record<NavIcon, string> = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  bell: "M6 17V11a6 6 0 1112 0v6l2 2H4l2-2zM10 21h4",
  students: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0",
  attendance: "M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h9",
  staff: "M16 11a3 3 0 100-6M8 12a3 3 0 100-6 3 3 0 000 6zM2 20a6 6 0 0112 0M15 14a6 6 0 017 6",
  billing: "M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zM3 10h18M7 15h3",
  results: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  setup: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4",
};

function Icon({ name }: { name: NavIcon }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// One nav, two layouts: a bottom tab bar on phones and a vertical sidebar list from md up.
export default function NavLinks({ links }: { links: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="safe-bottom fixed inset-x-0 bottom-0 z-20 flex border-t border-neutral-200 bg-white md:static md:flex-col md:gap-1 md:border-0 md:bg-transparent md:p-3"
    >
      {links.map((l) => {
        const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-0.5 py-2 text-[10px] font-medium md:flex-none md:flex-row md:gap-3 md:rounded-lg md:px-3 md:py-2 md:text-sm ${
              active ? "text-brand-700 md:bg-brand-50" : "text-neutral-500 hover:text-neutral-800 md:hover:bg-neutral-100"
            }`}
          >
            <span className="relative">
              <Icon name={l.icon} />
              {l.badge ? (
                <span className="absolute -right-2 -top-1.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                  {l.badge > 99 ? "99+" : l.badge}
                </span>
              ) : null}
            </span>
            <span className="whitespace-nowrap">{l.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
