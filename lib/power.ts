// What each member's power is made of: troops, buildings, research, heroes, hero gear, governor gear,
// charms, pets and masters. scripts/power.ts stores one reading per member per tracking day (GET
// /v1/alliances/{aid}/stats, one request per member); the pages compare the latest with a week before.
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { db } from "./db.ts";
import { compareParts, PARTS, type PowerReading, type PowerView } from "./powerParts.ts";

type Row = Record<string, unknown> & { uid: number; day: string; at: string; ranks: (number | null)[] | null };

const COLS = PARTS.map((p) => p.key).join(", ");
const reading = (r: Row): PowerReading => ({
  day: r.day, at: r.at,
  values: PARTS.map((p) => (r[p.key] == null ? null : Number(r[p.key]))),
  ranks: PARTS.map((_, i) => r.ranks?.[i] ?? null),
});

/**
 * Each player's latest reading and the one to compare it with: the closest to a week before it
 * (1–10 days back), so a new player or a missed day still gets a comparison. Players without a
 * reading are left out.
 */
export async function loadPower(uids: number[]): Promise<PowerView[]> {
  if (!uids.length) return [];
  const { rows } = await (await db()).query<Row & { n: number }>(
    `WITH latest AS (SELECT DISTINCT ON (uid) * FROM roster.power_parts WHERE uid = ANY($1::bigint[]) ORDER BY uid, day DESC),
          base AS (SELECT DISTINCT ON (p.uid) p.* FROM roster.power_parts p JOIN latest l USING (uid)
                   WHERE p.day BETWEEN l.day - 10 AND l.day - 1 ORDER BY p.uid, abs(p.day - (l.day - 7)), p.day)
     SELECT 1 AS n, uid, day::text AS day, at, ranks, ${COLS} FROM latest
     UNION ALL SELECT 0, uid, day::text, at, ranks, ${COLS} FROM base`, [uids]);
  const base = new Map(rows.filter((r) => !r.n).map((r) => [r.uid, reading(r)]));
  return rows.filter((r) => r.n).map((r) => compareParts(r.uid, reading(r), base.get(r.uid) ?? null));
}

export async function getMemberPower(uid: number): Promise<PowerView | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  return Number.isSafeInteger(uid) ? (await loadPower([uid]))[0] ?? null : null;
}

/** Everyone in the newest roster of one of our alliances who has a reading. */
export async function getAlliancePower(tag: string): Promise<PowerView[]> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const { rows } = await (await db()).query<{ uid: number }>(
    `SELECT uid FROM roster.member_snapshots WHERE snapshot_id =
       (SELECT id FROM roster.snapshots WHERE tag = $1 ORDER BY taken_at DESC LIMIT 1)`, [tag]);
  return loadPower(rows.map((r) => r.uid));
}
