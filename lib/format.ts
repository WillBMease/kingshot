export function fmt(n: number | null | undefined): string {
  if (n == null) return "–";
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e8 ? 0 : 1) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e5 ? 0 : 1) + "K";
  return String(n);
}

export const pct = (n: number) => n.toFixed(1) + "%";

// Servers in the cloud run on UTC, so times are shown in a fixed zone (override with DISPLAY_TZ).
export const DISPLAY_TZ = process.env.DISPLAY_TZ ?? "America/Los_Angeles";

export function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: DISPLAY_TZ,
  });
}

/** Avatars are either full CDN URLs or site-relative default portraits (/assets/icons/...). */
export function avatarSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//.test(url)) return url;
  return url.startsWith("/") ? `https://mightpulse.com${url}` : null;
}

/** "5h", "3d" for a number of hours (activity ages). */
export const idleText = (h: number) => (h < 1 ? "<1h" : h < 48 ? `${Math.floor(h)}h` : `${Math.floor(h / 24)}d`);
