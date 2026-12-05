"use server";

import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, AUTH_MAX_AGE, authToken, safeNext } from "@/lib/auth";

export async function login(formData: FormData) {
  const password = process.env.SITE_PASSWORD;
  const next = safeNext(formData.get("next"));
  if (!password) redirect(next);
  const given = Buffer.from(String(formData.get("password") ?? ""));
  const want = Buffer.from(password);
  if (given.length !== want.length || !timingSafeEqual(given, want))
    redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  (await cookies()).set(AUTH_COOKIE, await authToken(password), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: AUTH_MAX_AGE, path: "/",
  });
  redirect(next);
}
