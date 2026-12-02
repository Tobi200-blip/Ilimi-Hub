"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { cleanEmail, createAuthLogin, emailClash, phoneClash, tempPassword } from "@/lib/accounts";
import { normalisePhone } from "@/lib/phone";
import { dbError, str, UUID_RE, type FormState } from "@/lib/form";

const RELATIONSHIPS = ["Mother", "Father", "Guardian", "Other"];
const NOTE = "Share it with them privately. They must choose their own password when they first sign in. It will not be shown again.";

/**
 * Adds a guardian to a student. If someone in this school already has that phone number (a sibling's parent),
 * they are linked instead of duplicated. An email is optional and creates a parent-portal login.
 */
export async function addGuardian(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireUser("proprietor", "admin");
  const studentId = str(fd, "student_id");
  const fullName = str(fd, "full_name");
  const phone = normalisePhone(str(fd, "phone"));
  const relationship = str(fd, "relationship") || "Guardian";
  const emailRaw = str(fd, "email");
  const email = emailRaw ? cleanEmail(emailRaw) : null;

  if (!UUID_RE.test(studentId)) return { error: "Student not found." };
  if (fullName.length < 2 || fullName.length > 120) return { error: "Enter the guardian's full name." };
  if (!phone) return { error: "Enter a valid phone number. Example: 0801 234 5678. We use it for notifications." };
  if (!RELATIONSHIPS.includes(relationship)) return { error: "Choose how they are related." };
  if (emailRaw && !email) return { error: "That email address doesn't look right." };

  let password: string | null = null;
  try {
    const result = await withTenant(actor.schoolId, async (c) => {
      const s = await c.query("select 1 from students where id = $1", [studentId]);
      if (s.rowCount === 0) return { error: "Student not found." };

      const existing = await c.query<{ id: string; role: string; full_name: string; auth_user_id: string | null }>(
        "select id, role, full_name, auth_user_id from users where phone = $1",
        [phone]
      );
      let parentId: string;
      let name = fullName;
      let hasLogin = false;

      if (existing.rows[0]) {
        const p = existing.rows[0];
        if (p.role !== "parent") return { error: "That phone number belongs to a staff member." };
        parentId = p.id;
        name = p.full_name;
        hasLogin = !!p.auth_user_id;
      } else {
        const ins = await c.query(
          `insert into users (school_id, role, full_name, phone) values ($1, 'parent', $2, $3) returning id`,
          [actor.schoolId, fullName, phone]
        );
        parentId = ins.rows[0].id;
      }

      if (email && !hasLogin) {
        password = tempPassword();
        const authId = await createAuthLogin(c, name, email, password);
        await c.query("update users set auth_user_id = $2, email = $3, must_change_password = true where id = $1", [
          parentId,
          authId,
          email,
        ]);
      }

      await c.query(
        `insert into student_guardians (school_id, student_id, parent_id, relationship, is_primary)
         values ($1, $2, $3, $4, not exists (select 1 from student_guardians where student_id = $2))
         on conflict (student_id, parent_id) do update set relationship = excluded.relationship`,
        [actor.schoolId, studentId, parentId, relationship]
      );
      return { name, reused: !!existing.rows[0] };
    });

    if ("error" in result) return { error: result.error };
    revalidatePath(`/students/${studentId}/edit`);
    const base = result.reused ? `Linked ${result.name}, who is already in your school records.` : `Added ${result.name}.`;
    return {
      message: password
        ? `${base}\nSign-in email: ${email}\nTemporary password: ${password}\n${NOTE}`
        : base,
    };
  } catch (e) {
    if (emailClash(e)) return { error: "That email already has an account. Use a different email." };
    if (phoneClash(e)) return { error: "Someone in your school already has that phone number." };
    return { error: dbError(e) };
  }
}

export async function removeGuardian(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireUser("proprietor", "admin");
  const studentId = str(fd, "student_id");
  const parentId = str(fd, "parent_id");
  if (!UUID_RE.test(studentId) || !UUID_RE.test(parentId)) return { error: "Guardian not found." };

  try {
    await withTenant(actor.schoolId, async (c) => {
      await c.query("delete from student_guardians where student_id = $1 and parent_id = $2", [studentId, parentId]);
      // Keep one primary contact if anyone is left.
      await c.query(
        `update student_guardians set is_primary = true
         where student_id = $1 and parent_id = (select parent_id from student_guardians where student_id = $1 order by parent_id limit 1)
           and not exists (select 1 from student_guardians where student_id = $1 and is_primary)`,
        [studentId]
      );
    });
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath(`/students/${studentId}/edit`);
  return {};
}
