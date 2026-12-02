import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/session";
import ActionForm from "@/components/ActionForm";
import SignOutButton from "@/components/SignOutButton";
import { btnPrimary, card, input, label } from "@/lib/ui";
import { changePassword } from "./actions";

export default function ChangePasswordPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-neutral-500">Loading…</p>}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/dashboard");

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
      <div>
        <h1 className="text-2xl font-semibold">Choose a new password</h1>
        <p className="text-sm text-neutral-500">
          Welcome, {user.fullName}. You signed in with a temporary password, so please set your own to continue.
        </p>
      </div>
      <div className={card}>
        <ActionForm action={changePassword} className="space-y-4">
          <label className={label}>
            Temporary password
            <input name="current" type="password" required autoComplete="current-password" className={`${input} mt-1`} />
          </label>
          <label className={label}>
            New password
            <input name="next" type="password" required minLength={8} autoComplete="new-password" className={`${input} mt-1`} />
          </label>
          <label className={label}>
            Confirm new password
            <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={`${input} mt-1`} />
          </label>
          <button className={btnPrimary}>Save and continue</button>
        </ActionForm>
      </div>
      <div>
        <SignOutButton />
      </div>
    </main>
  );
}
