"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const groups = [
  { title: "MY WORKSPACE", items: [
    { label: "Dashboard", href: "/dashboard", icon: "⌂" },
    { label: "My Students", href: "/students", icon: "▦" },
    { label: "Attendance", href: "/attendance", icon: "◷" },
  ] },
  { title: "ACADEMICS", items: [
    { label: "Results & Scores", href: "/results", icon: "▤" },
    { label: "School Calendar", href: "/calendar", icon: "▣" },
  ] },
];

function active(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

export default function TeacherNavigation({ schoolName, fullName }: { schoolName: string; fullName: string }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const initials = fullName.split(/\\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase();

  return (
    <>
      {mobileOpen && <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-[#0d1b34]/55 md:hidden" onClick={() => setMobileOpen(false)} />}
      <button type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}
        className="fixed left-3 top-[17px] z-30 flex size-10 items-center justify-center rounded-lg border border-[#e5e9f0] bg-white text-xl text-[#14284b] shadow-sm md:hidden">☰</button>
      <aside className={`safe-bottom fixed inset-y-0 left-0 z-50 flex w-[min(84vw,290px)] shrink-0 flex-col bg-[#0d1b34] px-[18px] pb-5 pt-6 text-white shadow-2xl transition-transform duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:w-[244px] md:translate-x-0 md:shadow-none ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="mb-8 block leading-none">
          <span className="block text-[25px] font-bold tracking-[-.7px]">OMOWEX</span>
          <span className="mt-1 block text-[9px] font-bold tracking-[1px] text-[#c9a227]">TEACHER WORKSPACE</span>
        </Link>
        <nav aria-label="Teacher navigation" className="min-h-0 flex-1 space-y-7 overflow-y-auto pr-1">
          {groups.map(group => (
            <section key={group.title} className="space-y-2">
              <h2 className="px-1 text-[9px] font-bold tracking-[.6px] text-[#9aabc4]">{group.title}</h2>
              {group.items.map(item => (
                <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} aria-current={active(pathname, item.href) ? "page" : undefined}
                  className={`flex h-10 items-center gap-3 rounded-[8px] px-3 text-[12px] transition ${active(pathname, item.href) ? "bg-[#2b4166] font-semibold text-white shadow-sm" : "text-[#d9e2f0] hover:bg-white/10"}`}>
                  <span className="w-4 shrink-0 text-center text-[14px]">{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              ))}
            </section>
          ))}
        </nav>
        <div className="mt-4 flex min-h-[66px] items-center gap-3 rounded-[10px] bg-[#203653] px-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#dce6f2] text-[12px] font-bold text-[#17345b]">{initials}</span>
          <span className="min-w-0">
            <span className="block truncate text-[11px] font-bold">{fullName}</span>
            <span className="mt-1 block truncate text-[10px] text-[#b7c4d8]">{schoolName} · Teacher</span>
          </span>
        </div>
      </aside>
    </>
  );
}
