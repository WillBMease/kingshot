// City positions for everyone in the top-100 alliances: one batched player lookup per 50 players
// (each player counts as one API request). Keeps the latest position, shield and burn timers per player
// in roster.cities and records each relocation in roster.city_moves.
import type pg from "pg";
import { KID } from "./config.ts";
import { int, isoTime } from "./collect.ts";
import { apiGet } from "./mightpulse.ts";

const BATCH = 50;
/** Stay under the Mighty 360-per-minute limit with room for the hourly job: 6 batches (300) a minute. */
const PAUSE_MS = 10_500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type ApiPlayer = {
  uid?: number; kid?: number | null; nick_name?: string | null; power?: number | null; town_center_level?: number | null;
  x?: number | null; y?: number | null; shield_endtime?: unknown; burn_endtime?: unknown; avatar_url?: string | null;
  alliance?: { aid?: number | null; abbr?: string | null } | null;
};
type ApiPlayers = { players?: { ok?: boolean; uid?: number; cached_at?: number; player?: ApiPlayer }[] };

/** Everyone in the newest roster of each tracked and top-100 alliance (rosters from the last 2 days). */
async function targets(pool: pg.Pool): Promise<number[]> {
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const { rows } = await pool.query<{ uid: string }>(
    `WITH ours AS (SELECT DISTINCT ON (tag) id FROM roster.snapshots WHERE taken_at >= $1 ORDER BY tag, taken_at DESC),
          theirs AS (SELECT DISTINCT ON (aid) id FROM roster.watch_snapshots WHERE taken_at >= $1 ORDER BY aid, taken_at DESC)
     SELECT uid FROM roster.member_snapshots WHERE snapshot_id IN (SELECT id FROM ours)
     UNION SELECT uid FROM roster.watch_members WHERE snapshot_id IN (SELECT id FROM theirs)`, [since]);
  return rows.map((r) => Number(r.uid));
}

export async function refreshPositions(pool: pg.Pool, { limit = Infinity } = {}): Promise<string> {
  const uids = (await targets(pool)).slice(0, limit);
  if (!uids.length) return "positions: no rosters to look up";
  let stored = 0, moved = 0, missing = 0, failed = 0;
  for (let i = 0; i < uids.length; i += BATCH) {
    if (i) await sleep(PAUSE_MS);
    const batch = uids.slice(i, i + BATCH);
    let data: ApiPlayers;
    try {
      ({ data } = await apiGet<ApiPlayers>(`/players?ids=${batch.join(",")}&id_type=uid&include=base`));
    } catch (err) {
      failed += batch.length;
      console.warn(`positions batch ${i / BATCH + 1}: ${err instanceof Error ? err.message : err}`);
      continue;
    }
    const found = (data.players ?? []).filter((p) => p.ok !== false && p.player && int(p.player.x) != null && int(p.player.y) != null
      && (p.player.kid == null || int(p.player.kid) === KID));
    missing += batch.length - found.length;
    if (!found.length) continue;
    const at = (p: (typeof found)[number]) => isoTime(p.cached_at) ?? new Date().toISOString();
    const ps = found.map((p) => p.player!);
    const { rows: [r] } = await pool.query<{ moved: string }>(
      `WITH incoming AS (
         SELECT * FROM unnest($1::bigint[], $2::timestamptz[], $3::int[], $4::bigint[], $5::text[], $6::text[], $7::bigint[],
           $8::int[], $9::int[], $10::int[], $11::timestamptz[], $12::timestamptz[], $13::text[])
           AS t(uid, seen_at, kid, aid, abbr, nick_name, power, town_center_level, x, y, shield_until, burn_until, avatar_url)),
       moved AS (
         INSERT INTO roster.city_moves (uid, at, prev_at, from_x, from_y, to_x, to_y)
         SELECT i.uid, i.seen_at, c.seen_at, c.x, c.y, i.x, i.y FROM incoming i JOIN roster.cities c USING (uid)
         WHERE c.x IS NOT NULL AND (c.x, c.y) IS DISTINCT FROM (i.x, i.y) AND i.seen_at > c.seen_at
         ON CONFLICT DO NOTHING RETURNING 1),
       up AS (
         INSERT INTO roster.cities SELECT * FROM incoming
         ON CONFLICT (uid) DO UPDATE SET seen_at = EXCLUDED.seen_at, kid = EXCLUDED.kid, aid = EXCLUDED.aid, abbr = EXCLUDED.abbr,
           nick_name = EXCLUDED.nick_name, power = EXCLUDED.power, town_center_level = EXCLUDED.town_center_level,
           x = EXCLUDED.x, y = EXCLUDED.y, shield_until = EXCLUDED.shield_until, burn_until = EXCLUDED.burn_until,
           avatar_url = EXCLUDED.avatar_url
         WHERE EXCLUDED.seen_at >= roster.cities.seen_at RETURNING 1)
       SELECT (SELECT count(*) FROM moved) AS moved`,
      [ps.map((p, j) => int(p.uid ?? found[j].uid)), found.map(at), ps.map((p) => int(p.kid)), ps.map((p) => int(p.alliance?.aid) || null),
        ps.map((p) => p.alliance?.abbr || null), ps.map((p) => p.nick_name ?? null), ps.map((p) => int(p.power)),
        ps.map((p) => int(p.town_center_level)), ps.map((p) => int(p.x)), ps.map((p) => int(p.y)),
        ps.map((p) => isoTime(p.shield_endtime)), ps.map((p) => isoTime(p.burn_endtime)), ps.map((p) => p.avatar_url ?? null)]);
    stored += found.length;
    moved += Number(r?.moved ?? 0);
  }
  const extra = [missing && `${missing} without a position`, failed && `${failed} failed`].filter(Boolean).join(", ");
  return `positions: ${stored}/${uids.length} players, ${moved} moved${extra ? ` (${extra})` : ""}`;
}
