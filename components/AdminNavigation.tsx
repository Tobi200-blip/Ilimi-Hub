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

const tabs = [
  { label: "Dashboard", href: "/dashboard", icon: "⌂" },
  { label: "Students", href: "/students", icon: "▦" },
  { label: "Attendance", href: "/attendance", icon: "◷" },
  { label: "Results", href: "/results", icon: "▤" },
];

function active(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

export default function AdminNavigation({ schoolName, initials }: { schoolName: string; initials: string }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <>
      <aside className="hidden h-screen w-[244px] shrink-0 flex-col bg-[#0d1b34] px-[18px] pb-[22px] pt-7 text-white md:sticky md:top-0 md:flex">
        <Link href="/dashboard" className="mb-[15px] h-[70px] w-[210px] leading-none">
          <span className="block text-[25px] font-bold tracking-[-.7px]">OMOWEX</span>
          <span className="mt-1 block text-[9px] font-bold tracking-[1px] text-[#c9a227]">SCHOOL MANAGEMENT</span>
        </Link>
        <nav aria-label="Admin navigation" className="min-h-0 flex-1 space-y-[11px] overflow-y-auto pr-1">
          {groups.map((group) => (
            <section key={group.title} className="space-y-1">
              <h2 className="px-1 text-[9px] font-bold tracking-[.35px] text-[#9aabc4]">{group.title}</h2>
              {group.items.map((item) => item.soon ? (
                <div key={item.label} aria-disabled="true" className="flex h-[29px] cursor-not-allowed items-center gap-[9px] rounded-[7px] px-3 text-[11px] text-[#8392aa]/65">
                  <span className="w-4 text-center text-[13px]">{item.icon}</span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className="rounded-full border border-[#c9a227]/50 px-1.5 py-[1px] text-[8px] font-bold tracking-wide text-[#d6bb66]">SOON</span>
                </div>
              ) : (
                <Link key={item.label} href={item.href!} aria-current={active(pathname, item.href!) ? "page" : undefined}
                  className={`flex h-[29px] items-center gap-[9px] rounded-[7px] px-3 text-[12px] transition ${active(pathname, item.href!) ? "bg-[#2b4166] font-semibold text-white" : "text-[#d9e2f0] hover:bg-white/10"}`}>
                  <span className="w-4 text-center text-[13px]">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </Link>
              ))}
            </section>
          ))}
        </nav>
        <div className="mt-4 flex h-16 shrink-0 items-center gap-3 rounded-[10px] bg-[#203653] px-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#dce6f2] text-[12px] font-bold text-[#17345b]">{initials}</span>
          <span className="min-w-0">
            <span className="block truncate text-[11px] font-bold uppercase">{schoolName}</span>
            <span className="mt-1 block text-[11px] text-[#b7c4d8]">Administrator</span>
          </span>
        </div>
      </aside>

      <nav aria-label="Mobile navigation" className="safe-bottom fixed inset-x-0 bottom-0 z-40 flex border-t border-[#e5e9ef] bg-white px-2 pb-1 pt-2 md:hidden">
        {tabs.map((tab) => (
          <Link key={tab.href} href={tab.href} aria-current={active(pathname, tab.href) ? "page" : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1 text-[9px] ${active(pathname, tab.href) ? "font-bold text-[#14284b]" : "text-[#718096]"}`}>
            <span className={`text-[18px] leading-5 ${active(pathname, tab.href) ? "text-[#c9a227]" : ""}`}>{tab.icon}</span>
            {tab.label}
          </Link>
        ))}
        <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}
          className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1 text-[9px] ${moreOpen ? "font-bold text-[#14284b]" : "text-[#718096]"}`}>
          <span className="text-[18px] leading-5">•••</span>More
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 bg-[#0d1b34]/35 md:hidden" onClick={() => setMoreOpen(false)}>
          <section role="dialog" aria-modal="true" aria-label="More navigation" onClick={(event) => event.stopPropagation()}
            className="safe-bottom absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-[22px] bg-[#f7f6f1] p-4 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[19px] font-bold text-[#14284b]">More</span>
              <button type="button" onClick={() => setMoreOpen(false)} className="rounded-full px-3 py-1 text-sm text-[#718096]">Close ✕</button>
            </div>
            {groups.map((group) => (
              <section key={group.title} className="mb-2 rounded-xl border border-[#e5e9ef] bg-white p-3">
                <h2 className="mb-2 text-[10px] font-bold tracking-wide text-[#c9a227]">{group.title}</h2>
                <div className="grid grid-cols-2 gap-2">
                  {group.items.map((item) => item.soon ? (
                    <span key={item.label} className="flex items-center justify-between gap-1 py-1 text-[10px] text-[#9aa4b2]">
                      <span className="truncate">{item.label}</span><span className="shrink-0 rounded-full bg-[#f7eed6] px-1.5 py-0.5 text-[7px] font-bold text-[#9a7920]">SOON</span>
                    </span>
                  ) : (
                    <Link key={item.label} href={item.href!} onClick={() => setMoreOpen(false)}
                      className={`py-1 text-[11px] ${active(pathname, item.href!) ? "font-bold text-[#14284b]" : "text-[#34445d]"}`}>{item.label}</Link>
                  ))}
                </div>
              </section>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
