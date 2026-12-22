// Refuse scrambled data. On 2026-12-21 (about 07:00 to 17:00 UTC) MightPulse served random power, Town
// Center levels, VIP, city positions and governor gear for every player, while names, kills and
// membership stayed right. A Town Center can't go down in the game, and in ~9,000 good rosters it
// never did, so several members dropping at once means the copy is bad and must not be stored.
import type pg from "pg";
import { int } from "./collect.ts";

type Q = pg.Pool | pg.PoolClient;
export type Levels = Map<number, number>; // uid → Town Center level
type Leveled = { uid?: unknown; town_center_level?: unknown };

const MIN_DROPS = 2;
const MIN_SHARE = 0.1; // of the players in both copies; a scrambled copy shows 35-70%
const LOOK_BACK = 6;   // rosters to check before deciding which side is the bad one
const KEEP_DAYS = 30;  // how long rosters refused at collection are kept for inspection

export const levelsOf = (rows: Leveled[]): Levels => {
  const out: Levels = new Map();
  for (const r of rows) {
    const uid = int(r.uid), tc = int(r.town_center_level);
    if (uid != null && tc != null) out.set(uid, tc);
  }
  return out;
};

/** How many players in both copies have a lower Town Center in the newer one, and whether that's too many. */
export function tcDrops(older: Levels, newer: Levels): { shared: number; drops: number; scrambled: boolean } {
  let shared = 0, drops = 0;
  for (const [uid, tc] of newer) {
    const was = older.get(uid);
    if (was == null) continue;
    shared++;
    if (tc < was) drops++;
  }
  return { shared, drops, scrambled: drops >= MIN_DROPS && drops >= shared * MIN_SHARE };
}

export class ScrambledError extends Error {}

/**
 * Which stored rosters (newest first) contradict the incoming one. `reject`: the incoming copy is bad.
 * `heal`: indexes of stored ones that are bad instead, because the incoming copy agrees with an
 * older roster that they contradict too (a bad one got in, e.g. before there was anything to compare).
 */
export function judge(stored: Levels[], incoming: Levels): { reject: string | null; heal: number[] } {
  if (!stored.length) return { reject: null, heal: [] };
  const first = tcDrops(stored[0], incoming);
  if (!first.scrambled) return { reject: null, heal: [] };
  for (let k = 1; k < stored.length; k++) {
    const between = Array.from({ length: k }, (_, i) => i);
    if (tcDrops(stored[k], incoming).shared && !tcDrops(stored[k], incoming).scrambled
      && between.every((i) => tcDrops(stored[k], stored[i]).scrambled)) return { reject: null, heal: between };
  }
  return { reject: `scrambled data, not stored: Town Center went down for ${first.drops} of ${first.shared} members`, heal: [] };
}

const TABLES = {
  ours: ["roster.snapshots", "roster.member_snapshots", "roster.member_profiles"],
  watch: ["roster.watch_snapshots", "roster.watch_members", "roster.watch_profiles"],
} as const;

/** Move stored rosters out of the history into roster.rejected (a full copy, so nothing is lost). */
export async function setAside(q: Q, table: "ours" | "watch", ids: number[], reason: string): Promise<number> {
  if (!ids.length) return 0;
  const [snaps, members, profiles] = TABLES[table];
  await q.query(
    `INSERT INTO roster.rejected (source, taken_at, aid, reason, data)
     SELECT '${snaps}', s.taken_at, s.aid, $2, jsonb_build_object('snapshot', to_jsonb(s),
       'members', (SELECT jsonb_agg(to_jsonb(m)) FROM ${members} m WHERE m.snapshot_id = s.id),
       'profiles', (SELECT jsonb_agg(to_jsonb(p)) FROM ${profiles} p WHERE p.snapshot_id = s.id)
       ${table === "ours" ? ", 'kingdom_alliances', (SELECT jsonb_agg(to_jsonb(k)) FROM roster.kingdom_alliances k WHERE k.snapshot_id = s.id)" : ""})
     FROM ${snaps} s WHERE s.id = ANY($1::bigint[])`, [ids, reason]);
  const { rowCount } = await q.query(`DELETE FROM ${snaps} WHERE id = ANY($1::bigint[])`, [ids]);
  return rowCount ?? 0;
}

/**
 * Check a roster against the alliance's stored ones before storing it. Throws ScrambledError (after
 * keeping a copy in roster.rejected) if it's bad; sets stored ones aside if they turn out to be.
 */
export async function checkRoster(pool: pg.Pool, table: "ours" | "watch", aid: number, takenAt: string,
  members: Leveled[]): Promise<void> {
  const [snaps, memberTable] = TABLES[table];
  const { rows } = await pool.query<{ id: number; uid: number; town_center_level: number | null }>(
    `WITH s AS (SELECT id, taken_at FROM ${snaps} WHERE aid = $1 AND taken_at < $2 ORDER BY taken_at DESC LIMIT ${LOOK_BACK})
     SELECT s.id, m.uid, m.town_center_level FROM s JOIN ${memberTable} m ON m.snapshot_id = s.id ORDER BY s.taken_at DESC`,
    [aid, takenAt]);
  const ids = [...new Set(rows.map((r) => r.id))];
  const { reject, heal } = judge(ids.map((id) => levelsOf(rows.filter((r) => r.id === id))), levelsOf(members));
  if (heal.length) {
    const n = await setAside(pool, table, heal.map((i) => ids[i]), "contradicts the rosters before and after it");
    console.warn(`alliance ${aid}: set aside ${n} scrambled stored roster(s)`);
  }
  if (!reject) return;
  await pool.query(
    `INSERT INTO roster.rejected (source, taken_at, aid, reason, data) VALUES ('collection', $1, $2, $3, $4)`,
    [takenAt, aid, reject, JSON.stringify({ members: members.map((m) => {
      const r = m as Leveled & { power?: unknown };
      return [int(r.uid), int(r.power), int(r.town_center_level)];
    }) })]);
  await pool.query(`DELETE FROM roster.rejected WHERE source = 'collection' AND rejected_at < now() - make_interval(days => $1)`, [KEEP_DAYS]);
  throw new ScrambledError(reject);
}

/** Same test for players looked up one by one: their last known levels against the new ones. */
export async function lookupsScrambled(pool: pg.Pool, players: Leveled[]): Promise<boolean> {
  const now = levelsOf(players);
  if (!now.size) return false;
  const { rows } = await pool.query<Leveled>(
    `SELECT DISTINCT ON (uid) uid, town_center_level FROM (
       (SELECT DISTINCT ON (uid) uid, town_center_level, seen_at AS at FROM roster.player_days
         WHERE uid = ANY($1::bigint[]) AND town_center_level IS NOT NULL ORDER BY uid, day DESC)
       UNION ALL
       (SELECT DISTINCT ON (uid) uid, town_center_level, taken_at FROM roster.outside_snapshots
         WHERE uid = ANY($1::bigint[]) AND town_center_level IS NOT NULL ORDER BY uid, taken_at DESC)) x
     ORDER BY uid, at DESC`, [[...now.keys()]]);
  return tcDrops(levelsOf(rows), now).scrambled;
}
