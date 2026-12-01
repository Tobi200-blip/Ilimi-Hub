/**
 * Creates a school and its first proprietor account.
 * Uses the OWNER connection (DATABASE_URL_OWNER), because new schools can't be
 * inserted through RLS. Run from your own computer only. Never expose this as a public route.
 *
 *   npm run create-school -- --name "Bright Future Academy" --slug bright-future \
 *     --owner "Ada Obi" --email ada@example.com --password "a-strong-password"
 */
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  if (!v) {
    console.error(`Missing --${name}`);
    process.exit(1);
  }
  return v;
}

async function main() {
  const url = process.env.DATABASE_URL_OWNER;
  if (!url || url.includes("YOUR_")) {
    console.error("Set a real DATABASE_URL_OWNER in .env.local first.");
    process.exit(1);
  }

  const schoolName = arg("name");
  const slug = arg("slug").toLowerCase();
  const ownerName = arg("owner");
  const email = arg("email").toLowerCase();
  const password = arg("password");

  if (password.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query("begin");

    const school = await client.query(
      "insert into schools (name, slug) values ($1, $2) returning id",
      [schoolName, slug]
    );
    const schoolId: string = school.rows[0].id;

    const authUserId = randomUUID();
    await client.query(
      `insert into "user" (id, name, email, "emailVerified") values ($1, $2, $3, true)`,
      [authUserId, ownerName, email]
    );
    await client.query(
      `insert into "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
       values ($1, $2, 'credential', $2, $3, now())`,
      [randomUUID(), authUserId, await hashPassword(password)]
    );

    await client.query(
      `insert into users (school_id, auth_user_id, role, full_name, email)
       values ($1, $2, 'proprietor', $3, $4)`,
      [schoolId, authUserId, ownerName, email]
    );

    await client.query("commit");
    console.log(`Created school "${schoolName}" (${slug}) with proprietor ${email}`);
  } catch (err) {
    await client.query("rollback");
    console.error("Failed, nothing was saved:", (err as Error).message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
