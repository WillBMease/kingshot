// Snapshots are grouped into "tracking days". The daily run lands around 22:00–23:00 UTC, just
// before the 00:00 UTC reset, but a late or retried run (Mac asleep, network down) can slip past
// midnight UTC. Shifting by 12h keeps anything from 12:00 UTC on day D to 11:59 UTC on D+1 in day D.
const SHIFT_MS = 12 * 3_600_000;

export function dayKey(iso: string | Date): string {
  const ms = typeof iso === "string" ? new Date(iso).getTime() : iso.getTime();
  return new Date(ms - SHIFT_MS).toISOString().slice(0, 10);
}

/** "2026-12-05" → "Dec 5": a tracking-day key, not an instant, so no time zone shift. */
export function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
