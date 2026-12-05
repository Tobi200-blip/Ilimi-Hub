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
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export default function NavLinks({ links }: { links: NavItem[] }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {mobileOpen && <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-[#0d1b34]/50 md:hidden" onClick={() => setMobileOpen(false)} />}
      <button type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}
        className="fixed left-3 top-[17px] z-30 flex size-10 items-center justify-center rounded-lg border border-neutral-200 bg-white text-xl text-brand-700 shadow-sm md:hidden">☰</button>
      <aside className={`safe-bottom fixed inset-y-0 left-0 z-50 flex w-[min(84vw,290px)] shrink-0 flex-col border-r border-neutral-200 bg-white px-4 pb-5 pt-5 shadow-2xl transition-transform duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:w-60 md:translate-x-0 md:shadow-none md:transition-[width] ${mobileOpen ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "md:w-[76px] md:px-3" : ""}`}>
        <div className="mb-5 flex h-12 shrink-0 items-center justify-between">
          <span className={`font-bold tracking-tight text-brand-700 ${collapsed ? "md:hidden" : ""}`}>OMOWEX</span>
          {collapsed && <span className="hidden font-bold text-brand-700 md:block">O</span>}
          <button type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(v => !v)} className="hidden size-8 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 md:flex">{collapsed ? "›" : "‹"}</button>
          <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="rounded-md px-2 py-1 text-sm text-neutral-500 md:hidden">✕</button>
        </div>
        <nav aria-label="Main navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {links.map(link => (
            <Link key={link.href} href={link.href} aria-current={isActive(link.href) ? "page" : undefined} title={collapsed ? link.label : undefined}
              onClick={() => setMobileOpen(false)}
              className={`flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition ${isActive(link.href) ? "bg-brand-50 text-brand-700" : "text-neutral-600 hover:bg-neutral-100"}`}>
              <span className="shrink-0"><Icon name={link.icon} /></span>
              <span className={`min-w-0 flex-1 truncate ${collapsed ? "md:hidden" : ""}`}>{link.label}</span>
              {link.badge ? <span className={`rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white ${collapsed ? "md:hidden" : ""}`}>{link.badge > 99 ? "99+" : link.badge}</span> : null}
            </Link>
          ))}
        </nav>
      </aside>
    </>
  );
}
