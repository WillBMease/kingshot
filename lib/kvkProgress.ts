// The hourly preparation readings (roster.kvk_progress, written by scripts/kvk.ts).
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { KID } from "./config.ts";
import { db } from "./db.ts";
import type { Reading } from "./kvkPace.ts";

export async function getReadings(season: number): Promise<Reading[]> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const { rows } = await (await db()).query<{ taken_at: string; ours: string; theirs: string; alliances: [number, number | null, string | null, number][] | null }>(
    "SELECT taken_at, ours, theirs, alliances FROM roster.kvk_progress WHERE season = $1 AND kid = $2 ORDER BY taken_at", [season, KID]);
  return rows.map((r) => ({
    at: new Date(r.taken_at).getTime(), ours: Number(r.ours), theirs: Number(r.theirs),
    alliances: (r.alliances ?? []).map(([aid, kid, tag, score]) => ({ aid: Number(aid), kid, tag, score: Number(score) })),
  }));
}
