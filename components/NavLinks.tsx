"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export type NavIcon = "home" | "bell" | "students" | "attendance" | "results" | "fees" | "staff" | "billing" | "setup" | "calendar";
type NavItem = { href: string; label: string; icon: NavIcon; badge?: number; more?: boolean };

const PATHS: Record<NavIcon, string> = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  bell: "M6 17V11a6 6 0 1112 0v6l2 2H4l2-2zM10 21h4",
  students: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0",
  attendance: "M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h9",
  fees: "M2 7h20v10H2zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6 10v.01M18 14v.01",
  staff: "M16 11a3 3 0 100-6M8 12a3 3 0 100-6 3 3 0 000 6zM2 20a6 6 0 0112 0M15 14a6 6 0 017 6",
  billing: "M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zM3 10h18M7 15h3",
  results: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  calendar: "M4 7a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V7zM4 10h16M8 3v4M16 3v4",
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
// Links marked `more` move into a "More" sheet on phones so the bar never gets cramped.
export default function NavLinks({ links }: { links: NavItem[] }) {
  const pathname = usePathname();
  // The sheet is "open for" one path, so it closes by itself as soon as you navigate.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const overflow = links.filter((l) => l.more);
  const sheetOpen = openAt === pathname && overflow.length > 0;
  const tab = "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-0.5 py-2 text-[10px] font-medium md:flex-none md:flex-row md:gap-3 md:rounded-lg md:px-3 md:py-2 md:text-sm";
  const tone = (active: boolean) => (active ? "text-brand-700 md:bg-brand-50" : "text-neutral-500 hover:text-neutral-800 md:hover:bg-neutral-100");

  return (
    <>
      {sheetOpen && (
        <div className="fixed inset-0 z-10 md:hidden" onClick={() => setOpenAt(null)} role="presentation">
          <div
            className="safe-bottom absolute inset-x-3 bottom-16 rounded-2xl border border-neutral-200 bg-white p-2 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            {overflow.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={isActive(l.href) ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium ${isActive(l.href) ? "bg-brand-50 text-brand-700" : "text-neutral-700 hover:bg-neutral-100"}`}
              >
                <Icon name={l.icon} />
                {l.label}
              </Link>
            ))}
          </div>
        </div>
      )}
      <nav
        aria-label="Main"
        className="safe-bottom fixed inset-x-0 bottom-0 z-20 flex border-t border-neutral-200 bg-white md:static md:flex-col md:gap-1 md:border-0 md:bg-transparent md:p-3"
      >
        {links.map((l) => {
          const active = isActive(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`${tab} ${tone(active)} ${l.more ? "hidden md:flex" : ""}`}
            >
              <span className={`relative flex h-7 w-14 items-center justify-center rounded-full md:h-auto md:w-auto md:bg-transparent ${active ? "bg-brand-50" : ""}`}>
                <Icon name={l.icon} />
                {l.badge ? (
                  <span className="absolute right-1 top-0 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                    {l.badge > 99 ? "99+" : l.badge}
                  </span>
                ) : null}
              </span>
              <span className="whitespace-nowrap">{l.label}</span>
            </Link>
          );
        })}
        {overflow.length > 0 && (
          <button
            type="button"
            aria-expanded={sheetOpen}
            aria-label="More"
            onClick={() => setOpenAt(sheetOpen ? null : pathname)}
            className={`${tab} ${tone(overflow.some((l) => isActive(l.href)))} md:hidden`}
          >
            <span className={`flex h-7 w-14 items-center justify-center rounded-full ${overflow.some((l) => isActive(l.href)) ? "bg-brand-50" : ""}`}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </span>
            <span>More</span>
          </button>
        )}
      </nav>
    </>
  );
}
