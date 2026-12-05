import { redirect } from "next/navigation";
import { Wordmark } from "@/components/Logo";
import SignOutButton from "@/components/SignOutButton";
import { getCurrentUser } from "@/lib/session";
import { card } from "@/lib/ui";

export default async function NoStudents() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "parent") redirect("/dashboard");
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-10">
      <Wordmark className="text-4xl" />
      <div className={`${card} space-y-3`}>
        <h1 className="text-xl font-semibold tracking-tight">No active students on this account</h1>
        <p className="text-sm text-neutral-600">
          {user.schoolName} has no active students linked to your account. If you think this is a mistake, please contact the
          school office.
        </p>
        <SignOutButton />
      </div>
    </main>
  );
}
