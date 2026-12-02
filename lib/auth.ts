import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { pool } from "@/lib/db";

// Needs BETTER_AUTH_SECRET and BETTER_AUTH_URL in .env.local
export const auth = betterAuth({
  database: pool,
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
