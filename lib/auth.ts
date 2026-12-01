import { betterAuth } from "better-auth";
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
  plugins: [nextCookies()], // keep last
});
