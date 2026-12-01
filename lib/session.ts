import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pool, withTenant } from "@/lib/db";

export type Role = "proprietor" | "admin" | "teacher" | "parent";

export type CurrentUser = {
  userId: string; // users.id (our table)
  authUserId: string; // Better Auth user id
  schoolId: string;
  schoolName: string;
  role: Role;
  fullName: string;
};

/** Returns the logged-in user with school and role, or null. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  // Runs before a tenant is known, so it goes through the security-definer function.
  const { rows } = await pool.query(
    "select u_id, u_school_id, u_role from resolve_auth_user($1)",
    [session.user.id]
  );
  const link = rows[0];
  if (!link) return null; // Better Auth account with no school user, or deactivated

  // Now the tenant is known, so read the rest under RLS.
  const info = await withTenant(link.u_school_id, async (c) => {
    const u = await c.query("select full_name from users where id = $1", [link.u_id]);
    const s = await c.query("select name from schools where id = $1", [link.u_school_id]);
    return { fullName: u.rows[0]?.full_name as string, schoolName: s.rows[0]?.name as string };
  });

  return {
    userId: link.u_id,
    authUserId: session.user.id,
    schoolId: link.u_school_id,
    schoolName: info.schoolName,
    role: link.u_role as Role,
    fullName: info.fullName,
  };
});

/** For pages and server actions: redirects to /login if not signed in, and to /dashboard if the role isn't allowed. */
export async function requireUser(...roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles.length && !roles.includes(user.role)) redirect("/dashboard");
  return user;
}

/** For API routes: returns the user, or a Response (401/403) to return immediately. */
export async function requireApiUser(...roles: Role[]): Promise<CurrentUser | Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  if (roles.length && !roles.includes(user.role)) {
    return Response.json({ error: "Not allowed" }, { status: 403 });
  }
  return user;
}
