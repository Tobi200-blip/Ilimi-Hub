import { Suspense } from "react";
import { requireUser, type Role } from "@/lib/session";
import { withTenant } from "@/lib/db";
import NavLinks, { type NavIcon } from "@/components/NavLinks";
import AdminNavigation from "@/components/AdminNavigation";
import Link from "next/link";
import { Wordmark } from "@/components/Logo";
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

// The session is read at request time, so the whole signed-in area streams in behind this boundary.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-neutral-500">Loading…</p>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Parents see a count of unread alerts on their nav.
  const unread =
    user.role === "parent"
      ? await withTenant(user.schoolId, async (c) =>
          (
            await c.query<{ n: number }>(
              "select count(*)::int as n from notifications where user_id = $1 and channel = 'in_app' and read_at is null",
              [user.userId]
            )
          ).rows[0].n
        )
      : 0;
  if (user.role === "admin" || user.role === "proprietor") {
    const todayLabel = new Intl.DateTimeFormat("en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos",
    }).format(new Date());
    return (
      <div className="min-h-screen bg-[#f6f5f0] text-[#17243b] md:flex print:block">
        <AdminNavigation schoolName={user.schoolName} initials={user.schoolName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} />
        <div className="min-w-0 flex-1">
          <header className="flex min-h-[76px] items-center justify-between gap-3 border-b border-[#e5e9f0] bg-[#f6f5f0] px-4 md:px-[34px]">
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
          <main className="mx-auto w-full max-w-[1440px] space-y-5 px-4 pb-28 pt-6 md:px-[34px] md:pb-10 md:pt-7 print:max-w-none print:p-0">{children}</main>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-screen md:flex print:block">
      <aside className="print:hidden border-b border-neutral-200 bg-white md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 md:mx-0 md:max-w-none md:flex-col md:items-start md:gap-4 md:p-5">
          <div className="flex min-w-0 flex-1 items-center gap-3 md:w-full md:flex-none">
            <div className="min-w-0">
              <Wordmark className="text-2xl" />
              <p className="mt-1.5 truncate text-xs text-neutral-500">
                {user.schoolName} · <span className="capitalize">{user.role}</span>
              </p>
            </div>
          </div>
          <SignOutButton />
        </div>
        <NavLinks links={linksFor(user.role, unread)} />
      </aside>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 pb-28 pt-6 md:pb-10 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}
