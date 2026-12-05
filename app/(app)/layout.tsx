import { Suspense } from "react";
import { requireUser, type Role } from "@/lib/session";
import { withTenant } from "@/lib/db";
import NavLinks, { type NavIcon } from "@/components/NavLinks";
import AdminNavigation from "@/components/AdminNavigation";
import TeacherNavigation from "@/components/TeacherNavigation";
import Link from "next/link";
import SignOutButton from "@/components/SignOutButton";

function linksFor(role: Role, unread: number) {
  const links: { href: string; label: string; icon: NavIcon; badge?: number; more?: boolean }[] = [
    { href: "/dashboard", label: "Dashboard", icon: "home" },
  ];
  if (role === "parent") {
    links.push({ href: "/results", label: "Results", icon: "results" });
    links.push({ href: "/fees", label: "Fees", icon: "fees" });
    links.push({ href: "/notifications", label: "Alerts", icon: "bell", badge: unread });
  }
  if (role === "proprietor" || role === "admin" || role === "teacher") {
    links.push({ href: "/students", label: "Students", icon: "students", more: role !== "teacher" });
    links.push({ href: "/attendance", label: "Attendance", icon: "attendance" });
    links.push({ href: "/results", label: "Results", icon: "results" });
    links.push({ href: "/calendar", label: "Calendar", icon: "calendar", more: true });
  }
  if (role === "proprietor" || role === "admin") {
    links.push({ href: "/fees", label: "Fees", icon: "fees" });
    links.push({ href: "/staff", label: "Staff", icon: "staff", more: true });
    links.push({ href: "/billing", label: "Messages", icon: "billing", more: true });
    links.push({ href: "/setup", label: "Setup", icon: "setup", more: true });
  }
  return links;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p className="p-6 text-sm text-neutral-500">Loading…</p>}><Shell>{children}</Shell></Suspense>;
}

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const unread = user.role === "parent"
    ? await withTenant(user.schoolId, async c => (await c.query<{ n: number }>(
        "select count(*)::int as n from notifications where user_id = $1 and channel = 'in_app' and read_at is null",
        [user.userId]
      )).rows[0].n)
    : 0;

  if (user.role === "teacher") {
    const todayLabel = new Intl.DateTimeFormat("en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos",
    }).format(new Date());
    return (
      <div className="min-h-screen bg-[#f6f5f0] text-[#17243b] md:flex print:block">
        <div className="print:hidden"><TeacherNavigation schoolName={user.schoolName} fullName={user.fullName} /></div>
        <div className="min-w-0 flex-1">
          <header className="print:hidden flex min-h-[76px] items-center justify-between gap-3 border-b border-[#e5e9f0] bg-[#f6f5f0] px-4 pl-[58px] md:px-[34px]">
            <div className="min-w-0 md:hidden">
              <Link href="/dashboard" className="text-[19px] font-bold tracking-[-.5px] text-[#14284b]">OMOWEX</Link>
              <p className="truncate text-[10px] text-[#718096]">{user.schoolName}</p>
            </div>
            <p className="hidden text-[12px] text-[#718096] md:block">{todayLabel}</p>
            <div className="flex items-center gap-3">
              <span className="hidden text-[12px] font-semibold text-[#14284b] sm:inline">{user.fullName}</span>
              <SignOutButton />
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1440px] space-y-5 px-4 pb-8 pt-6 md:px-[34px] md:pt-7 print:max-w-none print:p-0">{children}</main>
        </div>
      </div>
    );
  }

  if (user.role === "admin" || user.role === "proprietor") {
    const todayLabel = new Intl.DateTimeFormat("en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos",
    }).format(new Date());
    return (
      <div className="min-h-screen bg-[#f6f5f0] text-[#17243b] md:flex print:block">
        <div className="print:hidden"><AdminNavigation schoolName={user.schoolName} initials={user.schoolName.split(/\\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase()} /></div>
        <div className="min-w-0 flex-1">
          <header className="print:hidden flex min-h-[76px] items-center justify-between gap-3 border-b border-[#e5e9f0] bg-[#f6f5f0] px-4 pl-[58px] md:px-[34px]">
            <div className="min-w-0 md:hidden">
              <Link href="/dashboard" className="text-[19px] font-bold tracking-[-.5px] text-[#14284b]">OMOWEX</Link>
              <p className="truncate text-[10px] text-[#718096]">{user.schoolName}</p>
            </div>
            <p className="hidden text-[12px] text-[#718096] md:block">{todayLabel}</p>
            <div className="hidden h-[42px] w-full max-w-[300px] items-center gap-2 rounded-[10px] border border-[#e2e8f0] bg-white px-3 text-[13px] text-[#94a3b8] md:flex">
              <span aria-hidden="true">⌕</span><span>Search anything...</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-[12px] text-[#718096] sm:inline md:hidden">{todayLabel}</span>
              <span className="text-[12px] font-semibold text-[#14284b]">Help</span>
              <SignOutButton />
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1440px] space-y-5 px-4 pb-8 pt-6 md:px-[34px] md:pt-7 print:max-w-none print:p-0">{children}</main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen md:flex print:block">
      <div className="print:hidden"><NavLinks links={linksFor(user.role, unread)} /></div>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 pb-8 pl-[58px] pt-6 md:px-6 md:pb-10 md:pt-6 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}
