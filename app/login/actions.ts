"use server";

import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, AUTH_MAX_AGE, authToken, safeNext } from "@/lib/auth";
import { signInOfficer, signOutOfficer } from "@/lib/officer";

/** One form for both passwords: the officers' (OFFICER_PASSWORD) and, if it's on, the site's (SITE_PASSWORD). */
export async function login(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const given = String(formData.get("password") ?? "");
  const site = process.env.SITE_PASSWORD;

  const a = Buffer.from(given), b = Buffer.from(site ?? "");
  const siteOk = !!site && a.length === b.length && timingSafeEqual(a, b);
  if (!siteOk) {
    const officer = await signInOfficer(given);
    if (officer !== "ok") redirect(`/login?error=${officer}&next=${encodeURIComponent(next)}`);
  }
  if (site) {
    (await cookies()).set(AUTH_COOKIE, await authToken(site), {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: AUTH_MAX_AGE, path: "/",
    });
  }
  redirect(next);
}

export async function logout() {
  await signOutOfficer();
  redirect("/");
}
