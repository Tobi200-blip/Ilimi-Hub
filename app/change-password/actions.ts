"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { str, type FormState } from "@/lib/form";

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const current = str(fd, "current");
  const next = String(fd.get("next") ?? "");
  const confirm = String(fd.get("confirm") ?? "");

  if (next.length < 8) return { error: "Your new password must be at least 8 characters." };
  if (next.length > 128) return { error: "Your new password is too long." };
  if (next !== confirm) return { error: "The two new passwords don't match." };
  if (next === current) return { error: "Choose a password different from the temporary one." };

  try {
    // Better Auth checks the current password before changing it.
    await auth.api.changePassword({
      body: { currentPassword: current, newPassword: next, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch {
    return { error: "The temporary password is not correct." };
  }

  await withTenant(user.schoolId, (c) =>
    c.query("update users set must_change_password = false where id = $1", [user.userId])
  );
  redirect("/dashboard");
}
