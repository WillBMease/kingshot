// Officer sign-in: one shared password (OFFICER_PASSWORD) that unlocks changing things, such as adding
// Bear Trap runs. Viewing stays open to everyone. Without the setting nobody can sign in.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { AUTH_MAX_AGE } from "./auth.ts";
import { db } from "./db.ts";

const COOKIE = "ks_officer";
const MAX_FAILS = 10; // wrong passwords per visitor per 15 minutes

const password = () => process.env.OFFICER_PASSWORD?.trim() || null;
const sign = (pw: string, text: string) => createHmac("sha256", pw).update(text).digest("hex");
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const officerSetUp = () => password() != null;

/** Is this visitor signed in as an officer? Call it in every action that changes something. */
export async function isOfficer(): Promise<boolean> {
  const pw = password();
  const token = (await cookies()).get(COOKIE)?.value;
  // Keyed by the password, so changing it signs everyone out.
  return pw != null && token != null && same(token, sign(pw, "kingshot-officer-v1"));
}

export type SignIn = "ok" | "wrong" | "blocked" | "off";

export async function signInOfficer(given: string): Promise<SignIn> {
  const pw = password();
  if (!pw) return "off";
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const who = sign(pw, `ip:${ip}`).slice(0, 32); // addresses aren't stored
  const pool = await db();
  const { rows: [{ n }] } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM roster.login_fails WHERE who = $1 AND at > now() - interval '15 minutes'", [who]);
  if (n >= MAX_FAILS) return "blocked";
  // Hashed first so the comparison takes the same time whatever the length.
  if (!same(sign(pw, given.trim()), sign(pw, pw))) {
    await pool.query("INSERT INTO roster.login_fails (who) VALUES ($1)", [who]);
    await pool.query("DELETE FROM roster.login_fails WHERE at < now() - interval '1 day'");
    return "wrong";
  }
  (await cookies()).set(COOKIE, sign(pw, "kingshot-officer-v1"), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: AUTH_MAX_AGE, path: "/",
  });
  return "ok";
}

export async function signOutOfficer(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
