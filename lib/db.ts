import { Pool, PoolClient } from "pg";

// Neon requires encrypted database connections. Enforce TLS even if the
// DATABASE_URL configured in a deployment is missing sslmode=require.
const databaseUrl = process.env.DATABASE_URL;
const secureDatabaseUrl = databaseUrl
  ? (() => {
      const url = new URL(databaseUrl);
      url.searchParams.set("sslmode", "require");
      return url.toString();
    })()
  : undefined;

// Reuse one pool across hot reloads in dev so we don't exhaust connections.
const g = globalThis as unknown as { pgPool?: Pool };

export const pool =
  g.pgPool ?? new Pool({ connectionString: secureDatabaseUrl, max: 5 });

if (process.env.NODE_ENV !== "production") g.pgPool = pool;

/**
 * Every tenant query goes through this.
 * Sets app.school_id for the transaction only (set_config ... true),
 * so Postgres RLS scopes every statement to that school.
 */
export async function withTenant<T>(
  schoolId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.school_id', $1, true)", [schoolId]);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}
