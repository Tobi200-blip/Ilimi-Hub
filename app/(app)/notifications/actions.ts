"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { dbError, type FormState } from "@/lib/form";

export async function markAllRead(): Promise<FormState> {
  const user = await requireUser();
  try {
    await withTenant(user.schoolId, (c) =>
      c.query(
        "update notifications set read_at = now() where user_id = $1 and channel = 'in_app' and read_at is null",
        [user.userId]
      )
    );
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/", "layout"); // refreshes the unread badge in the nav too
  return {};
}
