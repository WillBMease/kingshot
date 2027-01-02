// The opponent's cities for /kvk/map: where each one stands (read with the daily full rosters), joined to
// the fight scores every KvK page shares. Grading a city as a target is in lib/kvkTargets.ts.
import { cacheLife } from "next/cache";
import { db } from "./db.ts";
import { LONG } from "./kingdomAge.ts";
import type { KvkFighter } from "./kvkFighters.ts";

type Spot = { x: number; y: number; shieldUntil: string | null; seenAt: string };
export type EnemyCity = Spot & Pick<KvkFighter, "uid" | "name" | "aid" | "abbr" | "power" | "score" | "tc" | "killsWeek" | "quiet" | "troop" | "troopScore">;

const iso = (v: string | Date) => new Date(v).toISOString();

/** Where every player in the opponent's newest full rosters had their city. */
async function getSpots(opponent: number): Promise<[number, Spot][]> {
  "use cache: remote";
  cacheLife(LONG);
  const { rows } = await (await db()).query<{ uid: string; x: number; y: number; shield_until: string | Date | null; taken_at: string | Date }>(
    `WITH newest AS (SELECT DISTINCT ON (aid) id, taken_at FROM roster.watch_snapshots
                     WHERE kid = $1 AND kind = 'full' AND taken_at > now() - interval '7 days' ORDER BY aid, taken_at DESC)
     SELECT DISTINCT ON (p.uid) p.uid, p.x, p.y, p.shield_until, n.taken_at
     FROM newest n JOIN roster.watch_profiles p ON p.snapshot_id = n.id
     WHERE p.x IS NOT NULL AND p.y IS NOT NULL ORDER BY p.uid, n.taken_at DESC`, [opponent]);
  return rows.map((r) => [Number(r.uid), { x: r.x, y: r.y, shieldUntil: r.shield_until ? iso(r.shield_until) : null, seenAt: iso(r.taken_at) }]);
}

/** `now` is the server's clock, so shields count the same on the server and in the browser. */
export async function getEnemyCities(opponent: number, fighters: KvkFighter[]): Promise<{ cities: EnemyCity[]; now: number }> {
  const spots = new Map(await getSpots(opponent));
  const cities = fighters.flatMap((f) => {
    const s = f.ours ? undefined : spots.get(f.uid);
    return s ? [{
      ...s, uid: f.uid, name: f.name, aid: f.aid, abbr: f.abbr, power: f.power, score: f.score, tc: f.tc,
      killsWeek: f.killsWeek, quiet: f.quiet, troop: f.troop, troopScore: f.troopScore,
    }] : [];
  });
  return { cities, now: Date.now() };
}
