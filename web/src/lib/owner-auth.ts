import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

/**
 * Owner portal login: a single shared password (OWNER_PASSWORD, default "123"),
 * separate from staff Supabase accounts. The session is an HMAC-signed,
 * httpOnly cookie, so it can't be forged without the server secret.
 */

export const OWNER_COOKIE = "owner_session";
const SESSION_DAYS = 7;

function ownerPassword(): string {
  return process.env.OWNER_PASSWORD || "123";
}

function secret(): string {
  // Mixing in the password means changing it signs everyone out.
  const base = process.env.OWNER_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "local-dev-owner-secret";
  return `${base}:${ownerPassword()}`;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function checkOwnerPassword(input: string): boolean {
  return safeEqual(input, ownerPassword());
}

export function createOwnerSession(): { value: string; maxAge: number } {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const exp = String(Date.now() + maxAge * 1000);
  return { value: `${exp}.${sign(exp)}`, maxAge };
}

function validSession(value: string | undefined): boolean {
  if (!value) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || !safeEqual(sig, sign(exp))) return false;
  return Number(exp) > Date.now();
}

export async function isOwner(): Promise<boolean> {
  await connection(); // session expiry is checked against the request time
  const store = await cookies();
  return validSession(store.get(OWNER_COOKIE)?.value);
}

/** Call at the top of every owner page / data loader. */
export async function requireOwner(): Promise<void> {
  if (!(await isOwner())) redirect("/owner/login");
}
