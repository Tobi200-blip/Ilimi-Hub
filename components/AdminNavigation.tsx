"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const groups = [
  { title: "OVERVIEW", items: [{ label: "Dashboard", href: "/dashboard", icon: "⌂" }] },
  { title: "SCHOOL OPERATIONS", items: [
    { label: "Students", href: "/students", icon: "▦" },
    { label: "Attendance", href: "/attendance", icon: "◷" },
    { label: "Calendar", href: "/calendar", icon: "▣" },
    { label: "Staff & Teachers", href: "/staff", icon: "♙" },
    { label: "Messages", href: "/billing", icon: "✉" },
    { label: "Announcements", soon: true, icon: "◉" },
    { label: "Admissions & Enquiries", soon: true, icon: "＋" },
    { label: "Classroom Intelligence", soon: true, icon: "▤" },
  ] },
  { title: "ACADEMICS", items: [
    { label: "Results & Examinations", href: "/results", icon: "▤" },
    { label: "Curriculum & Schemes", soon: true, icon: "▧" },
    { label: "Lesson Planning", soon: true, icon: "✎" },
    { label: "Timetable", soon: true, icon: "▦" },
    { label: "Exam Questions", soon: true, icon: "▤" },
  ] },
  { title: "TEACHER DEVELOPMENT", items: [
    { label: "Teacher Performance", soon: true, icon: "✦" },
    { label: "CPD & TRCN", soon: true, icon: "◎" },
    { label: "Teacher Recruitment", soon: true, icon: "♙" },
    { label: "Staff Presentations", soon: true, icon: "▥" },
    { label: "Duty Rosters", soon: true, icon: "◷" },
  ] },
  { title: "FINANCE & ADMINISTRATION", items: [
    { label: "Fees & Payments", href: "/fees", icon: "₦" },
    { label: "Reports & Analytics", soon: true, icon: "▥" },
    { label: "Newsletter", soon: true, icon: "✉" },
    { label: "School Settings", href: "/setup", icon: "⚙" },
    { label: "Audit Log", soon: true, icon: "≡" },
  ] },
];

function active(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

export default function AdminNavigation({ schoolName, initials }: { schoolName: string; initials: string }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {mobileOpen && <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-[#0d1b34]/50 md:hidden" onClick={() => setMobileOpen(false)} />}
      <button type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}
        className="fixed left-3 top-[19px] z-30 flex size-10 items-center justify-center rounded-lg border border-[#e5e9f0] bg-white text-xl text-[#14284b] shadow-sm md:hidden">☰</button>

      <aside className={`safe-bottom fixed inset-y-0 left-0 z-50 flex w-[min(84vw,290px)] shrink-0 flex-col bg-[#0d1b34] px-[18px] pb-5 pt-6 text-white shadow-2xl transition-transform duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:w-[244px] md:translate-x-0 md:shadow-none md:transition-[width] ${mobileOpen ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "md:w-[76px] md:px-3" : ""}`}>
        <div className="mb-4 flex h-[58px] shrink-0 items-start justify-between gap-2">
          <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="min-w-0 leading-none">
            <span className={`block text-[25px] font-bold tracking-[-.7px] ${collapsed ? "md:hidden" : ""}`}>OMOWEX</span>
            <span className={`mt-1 block text-[9px] font-bold tracking-[1px] text-[#c9a227] ${collapsed ? "md:hidden" : ""}`}>SCHOOL MANAGEMENT</span>
            {collapsed && <span className="hidden text-xl font-bold md:block">O</span>}
          </Link>
          <button type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(v => !v)}
            className="hidden size-8 shrink-0 items-center justify-center rounded-md text-[#d9e2f0] hover:bg-white/10 md:flex">{collapsed ? "›" : "‹"}</button>
          <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="rounded-md px-2 py-1 text-sm text-[#d9e2f0] hover:bg-white/10 md:hidden">✕</button>
        </div>

        <nav aria-label="Admin navigation" className="min-h-0 flex-1 space-y-[11px] overflow-y-auto pr-1">
          {groups.map(group => (
            <section key={group.title} className="space-y-1">
              <h2 className={`px-1 text-[9px] font-bold tracking-[.35px] text-[#9aabc4] ${collapsed ? "md:hidden" : ""}`}>{group.title}</h2>
              {group.items.map(item => item.soon ? (
                <div key={item.label} title={item.label} aria-disabled="true" className="flex h-[34px] cursor-not-allowed items-center gap-[9px] rounded-[7px] px-3 text-[11px] text-[#8392aa]/65">
                  <span className="w-4 shrink-0 text-center text-[13px]">{item.icon}</span>
                  <span className={`min-w-0 flex-1 truncate ${collapsed ? "md:hidden" : ""}`}>{item.label}</span>
                  <span className={`rounded-full border border-[#c9a227]/50 px-1.5 py-[1px] text-[8px] font-bold tracking-wide text-[#d6bb66] ${collapsed ? "md:hidden" : ""}`}>SOON</span>
                </div>
              ) : (
                <Link key={item.label} href={item.href!} title={collapsed ? item.label : undefined} onClick={() => setMobileOpen(false)} aria-current={active(pathname, item.href!) ? "page" : undefined}
                  className={`flex h-[34px] items-center gap-[9px] rounded-[7px] px-3 text-[12px] transition ${active(pathname, item.href!) ? "bg-[#2b4166] font-semibold text-white" : "text-[#d9e2f0] hover:bg-white/10"}`}>
                  <span className="w-4 shrink-0 text-center text-[13px]">{item.icon}</span>
                  <span className={`truncate ${collapsed ? "md:hidden" : ""}`}>{item.label}</span>
                </Link>
              ))}
            </section>
          ))}
        </nav>
        <div className={`mt-4 flex h-16 shrink-0 items-center gap-3 rounded-[10px] bg-[#203653] px-3 ${collapsed ? "md:justify-center md:px-1" : ""}`}>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#dce6f2] text-[12px] font-bold text-[#17345b]">{initials}</span>
          <span className={`min-w-0 ${collapsed ? "md:hidden" : ""}`}>
            <span className="block truncate text-[11px] font-bold uppercase">{schoolName}</span>
            <span className="mt-1 block text-[11px] text-[#b7c4d8]">Administrator</span>
          </span>
        </div>
      </aside>
    </>
  );
}
