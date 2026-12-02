import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { hashPassword } from "better-auth/crypto";

// No 0/O/1/l/I so a password read out over the phone or typed from WhatsApp isn't misread.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** A random 10-character temporary password, e.g. "k7mh2xqa4e". */
export function tempPassword(): string {
  let out = "";
  for (let i = 0; i < 10; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function cleanEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

/** Creates the Better Auth user + credential account. Runs inside the caller's transaction. Returns the auth user id. */
export async function createAuthLogin(c: PoolClient, name: string, email: string, password: string): Promise<string> {
  const authUserId = randomBytes(16).toString("hex");
  await c.query(`insert into "user" (id, name, email, "emailVerified") values ($1, $2, $3, true)`, [
    authUserId,
    name,
    email,
  ]);
  await c.query(
    `insert into "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
     values ($1, $2, 'credential', $2, $3, now())`,
    [randomUUID(), authUserId, await hashPassword(password)]
  );
  return authUserId;
}

/** Replaces a login's password and signs them out everywhere. Runs inside the caller's transaction. */
export async function setLoginPassword(c: PoolClient, authUserId: string, password: string) {
  await c.query(
    `update "account" set password = $2, "updatedAt" = now() where "userId" = $1 and "providerId" = 'credential'`,
    [authUserId, await hashPassword(password)]
  );
  await c.query(`delete from "session" where "userId" = $1`, [authUserId]);
}

/** Better Auth's email column is unique across all schools, so a clash can come from another school. */
export function emailClash(err: unknown): boolean {
  const e = err as { code?: string; constraint?: string };
  return e?.code === "23505" && (e.constraint === "user_email_key" || /email/.test(e.constraint ?? ""));
}
export function phoneClash(err: unknown): boolean {
  const e = err as { code?: string; constraint?: string };
  return e?.code === "23505" && /phone/.test(e.constraint ?? "");
}
