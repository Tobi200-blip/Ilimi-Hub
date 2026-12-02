import { Suspense } from "react";
import { requireUser, type Role } from "@/lib/session";
import NavLinks from "@/components/NavLinks";
import SignOutButton from "@/components/SignOutButton";

function linksFor(role: Role) {
  const links = [{ href: "/dashboard", label: "Dashboard" }];
  if (role === "proprietor" || role === "admin" || role === "teacher") {
    links.push({ href: "/students", label: "Students" });
  }
  if (role === "proprietor" || role === "admin") {
    links.push({ href: "/staff", label: "Staff" });
    links.push({ href: "/setup", label: "Setup" });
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
  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 pt-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user.schoolName}</p>
              <p className="truncate text-xs capitalize text-neutral-500">
                {user.fullName} · {user.role}
              </p>
            </div>
            <SignOutButton />
          </div>
          <NavLinks links={linksFor(user.role)} />
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">{children}</main>
    </div>
  );
}
