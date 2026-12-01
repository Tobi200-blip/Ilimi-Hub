import { requireUser } from "@/lib/session";
import SignOutButton from "@/components/SignOutButton";

export default async function DashboardPage() {
  const user = await requireUser();

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <div>
        <p className="text-sm text-neutral-500">{user.schoolName}</p>
        <h1 className="text-2xl font-semibold">Welcome, {user.fullName}</h1>
        <p className="text-sm text-neutral-500 capitalize">Signed in as {user.role}</p>
      </div>
      <SignOutButton />
    </main>
  );
}
