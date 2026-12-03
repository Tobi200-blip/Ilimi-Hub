/**
 * Adds message credit to a school's balance. Uses the OWNER connection (DATABASE_URL_OWNER),
 * because the app itself is not allowed to write top-ups. Run from your own computer only.
 *
 *   npm run add-credit -- --school bright-future --amount 5000 --note "Bank transfer 2 Dec" --reference TRF-1042
 *
 * --reference is optional but recommended: using the same reference twice is refused, so a top-up can't be applied twice.
 */
import { Pool } from "pg";

function arg(name: string, required = true): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  if (!v && required) {
    console.error(`Missing --${name}`);
    process.exit(1);
  }
  return v ?? "";
}

async function main() {
  const url = process.env.DATABASE_URL_OWNER;
  if (!url || url.includes("YOUR_") || url.includes("YOUR-")) {
    console.error("Set a real DATABASE_URL_OWNER in .env.local first.");
    process.exit(1);
  }
  const slug = arg("school").toLowerCase();
  const amount = Number(arg("amount"));
  const note = arg("note", false) || "Top-up";
  const reference = arg("reference", false) || null;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    console.error("--amount must be a positive number of naira (up to 10,000,000).");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url });
  try {
    const school = await pool.query("select id, name from schools where slug = $1", [slug]);
    if (school.rowCount === 0) {
      console.error(`No school with slug "${slug}".`);
      process.exitCode = 1;
      return;
    }
    const { id, name } = school.rows[0];
    await pool.query(
      "insert into message_ledger (school_id, kind, amount, note, reference) values ($1, 'topup', $2, $3, $4)",
      [id, amount, note, reference]
    );
    await pool.query(
      "insert into audit_log (school_id, actor_id, actor_name, action, entity, summary, after) values ($1, null, 'Ilimi Hub (top-up script)', 'wallet.topup', 'school', $2, $3)",
      [id, `Added ₦${amount.toLocaleString("en-NG")} message credit (${note})`, JSON.stringify({ amount, note, reference })]
    );
    const bal = await pool.query("select coalesce(sum(amount), 0) as b from message_ledger where school_id = $1", [id]);
    console.log(`Added ₦${amount.toLocaleString("en-NG")} to ${name}. New balance: ₦${Number(bal.rows[0].b).toLocaleString("en-NG")}`);
  } catch (e) {
    const err = e as { code?: string; message: string };
    console.error(err.code === "23505" ? "That reference was already used, so nothing was added." : `Failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
