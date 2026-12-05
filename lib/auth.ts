// Shared-password gate. Off unless SITE_PASSWORD is set (off on the live site and locally for now).
// The cookie holds an HMAC of a fixed string keyed by the password, so changing the password
// signs everyone out.
export const AUTH_COOKIE = "ks_auth";
export const AUTH_MAX_AGE = 60 * 60 * 24 * 90; // 90 days

export async function authToken(password: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("kingshot-roster-v1"));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Only same-site paths, so ?next= can't send people elsewhere. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
