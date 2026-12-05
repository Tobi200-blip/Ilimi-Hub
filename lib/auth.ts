import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { pool } from "@/lib/db";

// Better Auth requires the exact browser origin to be trusted. Vercel assigns
// each preview deployment its own hostname, exposed without a protocol in
// VERCEL_URL / VERCEL_BRANCH_URL.
const trustedOrigins = [
  process.env.BETTER_AUTH_URL,
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  process.env.VERCEL_BRANCH_URL
    ? `https://${process.env.VERCEL_BRANCH_URL}`
    : undefined,
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : undefined,
  ...(process.env.NODE_ENV !== "production" ? ["http://localhost:3000"] : []),
].filter((origin): origin is string => Boolean(origin));

export const auth = betterAuth({
  database: pool,
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    // No public sign-up: accounts are created by the school (create-school script, later an invite flow).
    disableSignUp: true,
    minPasswordLength: 8,
  },
  databaseHooks: {
    session: {
      create: {
        // Deactivated staff (or a login with no school record) can't start a session.
        before: async (session) => {
          const { rows } = await pool.query("select 1 from resolve_auth_user($1)", [session.userId]);
          if (rows.length === 0) {
            throw new APIError("FORBIDDEN", { message: "This account is not active. Please contact your school." });
          }
          return { data: session };
        },
      },
    },
  },
  plugins: [nextCookies()], // keep last
});
