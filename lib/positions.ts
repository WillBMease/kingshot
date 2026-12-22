// City positions and a daily history for every player we can find in the kingdom. MightPulse has no
// "every player" list, so players are found through the rosters we keep (tracked and top-100
// alliances) and the kingdom's player leaderboards, and stay in roster.players from then on, so a
// player who leaves the top alliances or goes alliance-less is still followed.
//
// Each player costs one API request per lookup (batched 50 at a time). Players whose city is on the
// map are looked up every pass (every 6 hours); players with no city (inactive cities are removed
// after about 3 weeks, or the player left the kingdom) only once a day, and after a month of misses
// once a week. Players MightPulse hasn't seen before come back "pending" and are asked again once
// at the end of the pass.
//
// Writes the latest position, shield and burn timers to roster.cities, each relocation to
// roster.city_moves, and to roster.player_days a row of numbers per player per tracking day, only when
// something changed (thinned to one a week after 90 days). Names, alliance tags and avatars are kept
// once, in roster.players / player_names / alliance_names / avatars.
import type pg from "pg";
import { HOME_WATCH, KID } from "./config.ts";
import { int, isoTime } from "./collect.ts";
import { dayKey } from "./days.ts";
import { apiGet, type ApiBoard } from "./mightpulse.ts";
import { saveAvatars } from "./avatars.ts";
import { lookupsScrambled } from "./guard.ts";

const BATCH = 50;
/** Stay under the Mighty 360-per-minute limit with room for the hourly job: 6 batches (300) a minute. */
const PAUSE_MS = 10_500;
/** Scrambled batches (lib/guard.ts) before giving up on the pass. */
const MAX_SCRAMBLED = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Player leaderboards (top 100 each) used to find players outside the alliances whose rosters we keep. */
const BOARDS = [
  "personal_power", "kills", "town_center", "hero_total", "single_hero", "troop_power", "building_power",
  "research_power", "hero_equip", "hero_no_equip", "gov_gear", "gov_charm", "pet_power", "rebel_conquest",
  "island_prosperity", "migrant_score", "mystic_trial", "master_power",
];

type ApiPlayer = {
  uid?: number; governor_id?: number | null; kid?: number | null; nick_name?: string | null; power?: number | null;
  town_center_level?: number | null; kills?: number | null; vip?: number | null;
  x?: number | null; y?: number | null; shield_endtime?: unknown; burn_endtime?: unknown; avatar_url?: string | null;
  alliance?: { aid?: number | null; abbr?: string | null; name?: string | null; rank?: number | null } | null;
};
type ApiPlayers = {
  players?: { ok?: boolean; uid?: number; cached_at?: number; player?: ApiPlayer }[];
  not_found?: unknown[]; pending?: unknown[]; failed?: unknown[]; retry_after?: number;
};
type Found = { uid: number; at: string; p: ApiPlayer };

/** The ids in a not_found / pending / failed list, whether it holds bare ids or objects. */
const idsOf = (xs: unknown[] | undefined): number[] =>
  (xs ?? []).map((x) => (x && typeof x === "object" ? int((x as { uid?: unknown; id?: unknown }).uid ?? (x as { id?: unknown }).id) : int(x)))
    .filter((n): n is number => n != null);
const retryAfter = (d: ApiPlayers): number =>
  Math.max(int(d.retry_after) ?? 0, ...(d.pending ?? []).map((x) => (x && typeof x === "object" ? int((x as { retry_after?: unknown }).retry_after) ?? 0 : 0)));

/** Everyone on the kingdom's player leaderboards, with the first board each was found on. */
async function boardPlayers(): Promise<Map<number, string>> {
  const found = new Map<number, string>();
  for (const board of BOARDS) {
    try {
      const { data } = await apiGet<ApiBoard>(`/kingdoms/${KID}/ranks?board=${board}&limit=100`);
      for (const b of data.boards ?? []) for (const r of b.rows ?? []) {
        const uid = int((r as { uid?: unknown }).uid);
        if (uid != null && !found.has(uid)) found.set(uid, `board:${board}`);
      }
    } catch (err) {
      console.warn(`positions: board ${board}: ${err instanceof Error ? err.message : err}`);
    }
  }
  return found;
}

/** Registers newly found players, then returns everyone due for a lookup this pass. */
async function targets(pool: pg.Pool, boards: Map<number, string>): Promise<{ uids: number[]; added: number }> {
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const { rows } = await pool.query<{ uid: string }>(
    `WITH ours AS (SELECT DISTINCT ON (tag) id FROM roster.snapshots WHERE taken_at >= $1 ORDER BY tag, taken_at DESC),
          theirs AS (SELECT DISTINCT ON (aid) id FROM roster.watch_snapshots WHERE taken_at >= $1 AND ${HOME_WATCH} ORDER BY aid, taken_at DESC)
     SELECT uid FROM roster.member_snapshots WHERE snapshot_id IN (SELECT id FROM ours)
     UNION SELECT uid FROM roster.watch_members WHERE snapshot_id IN (SELECT id FROM theirs)`, [since]);
  const seen = new Map<number, string>(rows.map((r) => [Number(r.uid), "roster"]));
  for (const [uid, src] of boards) if (!seen.has(uid)) seen.set(uid, src);
  const { rowCount } = await pool.query(
    `INSERT INTO roster.players (uid, source) SELECT * FROM unnest($1::bigint[], $2::text[]) ON CONFLICT (uid) DO NOTHING`,
    [[...seen.keys()], [...seen.values()]]);
  const { rows: due } = await pool.query<{ uid: string }>(
    `SELECT uid FROM roster.players
     WHERE last_checked IS NULL OR misses < 2
        OR (misses < 120 AND last_checked < now() - interval '23 hours')
        OR last_checked < now() - interval '7 days'
     ORDER BY last_found DESC NULLS LAST, uid`);
  return { uids: due.map((r) => Number(r.uid)), added: rowCount ?? 0 };
}

/** Stores one batch of lookups; returns how many cities moved. */
async function store(pool: pg.Pool, found: Found[]): Promise<number> {
  if (!found.length) return 0;
  const ps = found.map((f) => f.p);
  const days = found.map((f) => dayKey(f.at));

  // Things that rarely change, kept once: identity on roster.players, name runs, alliance tags, avatars.
  await pool.query(
    `UPDATE roster.players p SET nick_name = COALESCE(t.name, p.nick_name), governor_id = COALESCE(t.gid, p.governor_id), kid = COALESCE(t.kid, p.kid)
     FROM unnest($1::bigint[], $2::text[], $3::bigint[], $4::int[]) AS t(uid, name, gid, kid) WHERE p.uid = t.uid`,
    [found.map((f) => f.uid), ps.map((p) => p.nick_name ?? null), ps.map((p) => int(p.governor_id)), ps.map((p) => int(p.kid))]);
  await pool.query(
    `WITH inc AS (SELECT * FROM unnest($1::bigint[], $2::text[], $3::date[]) AS t(uid, name, day) WHERE name IS NOT NULL),
     cur AS (SELECT DISTINCT ON (uid) uid, name, first_day FROM roster.player_names WHERE uid IN (SELECT uid FROM inc) ORDER BY uid, first_day DESC),
     same AS (UPDATE roster.player_names n SET last_day = GREATEST(n.last_day, i.day)
              FROM inc i JOIN cur c USING (uid) WHERE n.uid = c.uid AND n.first_day = c.first_day AND c.name = i.name RETURNING n.uid)
     INSERT INTO roster.player_names (uid, name, first_day, last_day)
     SELECT i.uid, i.name, i.day, i.day FROM inc i LEFT JOIN cur c USING (uid) WHERE c.uid IS NULL OR c.name <> i.name
     ON CONFLICT (uid, first_day) DO UPDATE SET name = EXCLUDED.name, last_day = EXCLUDED.last_day`,
    [found.map((f) => f.uid), ps.map((p) => p.nick_name ?? null), days]);
  const alliances = new Map<number, ApiPlayer["alliance"]>();
  for (const p of ps) { const aid = int(p.alliance?.aid); if (aid) alliances.set(aid, p.alliance); }
  if (alliances.size) await pool.query(
    `INSERT INTO roster.alliance_names (aid, abbr, name) SELECT * FROM unnest($1::bigint[], $2::text[], $3::text[])
     ON CONFLICT (aid) DO UPDATE SET abbr = EXCLUDED.abbr, name = EXCLUDED.name, updated_at = now()
     WHERE (roster.alliance_names.abbr, roster.alliance_names.name) IS DISTINCT FROM (EXCLUDED.abbr, EXCLUDED.name)`,
    [[...alliances.keys()], [...alliances.values()].map((a) => a?.abbr || null), [...alliances.values()].map((a) => a?.name || null)]);
  await saveAvatars(pool, found.map((f) => ({ uid: f.uid, avatar_url: f.p.avatar_url })));

  // The numbers, one row per player per tracking day, and only when something changed since their
  // last stored row (so players whose city is gone, or who didn't play, add nothing).
  await pool.query(
    `WITH inc AS (
       SELECT * FROM unnest($1::bigint[], $2::date[], $3::timestamptz[], $4::bigint[], $5::int[], $6::bigint[], $7::int[],
         $8::bigint[], $9::int[], $10::int[], $11::int[])
         AS t(uid, day, seen_at, aid, alliance_rank, power, town_center_level, kills, vip, x, y)),
     prev AS (SELECT DISTINCT ON (d.uid) d.* FROM roster.player_days d WHERE d.uid IN (SELECT uid FROM inc) ORDER BY d.uid, d.day DESC)
     INSERT INTO roster.player_days (uid, day, seen_at, aid, alliance_rank, power, town_center_level, kills, vip, x, y)
     SELECT i.* FROM inc i LEFT JOIN prev p USING (uid)
     WHERE p.uid IS NULL OR (i.aid, i.alliance_rank, i.power, i.town_center_level, i.kills, i.vip, i.x, i.y)
       IS DISTINCT FROM (p.aid, p.alliance_rank, p.power, p.town_center_level, p.kills, p.vip, p.x, p.y)
     ON CONFLICT (uid, day) DO UPDATE SET seen_at = EXCLUDED.seen_at, aid = EXCLUDED.aid, alliance_rank = EXCLUDED.alliance_rank,
       power = EXCLUDED.power, town_center_level = EXCLUDED.town_center_level, kills = EXCLUDED.kills, vip = EXCLUDED.vip,
       x = EXCLUDED.x, y = EXCLUDED.y
     WHERE EXCLUDED.seen_at >= roster.player_days.seen_at`,
    [found.map((f) => f.uid), days, found.map((f) => f.at), ps.map((p) => int(p.alliance?.aid) || null),
      ps.map((p) => int(p.alliance?.rank)), ps.map((p) => int(p.power)), ps.map((p) => int(p.town_center_level)),
      ps.map((p) => int(p.kills)), ps.map((p) => int(p.vip)), ps.map((p) => int(p.x)), ps.map((p) => int(p.y))]);

  const onMap = found.filter((f) => int(f.p.x) != null && int(f.p.y) != null);
  if (!onMap.length) return 0;
  const cs = onMap.map((f) => f.p);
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
    [onMap.map((f) => f.uid), onMap.map((f) => f.at), cs.map((p) => int(p.kid)), cs.map((p) => int(p.alliance?.aid) || null),
      cs.map((p) => p.alliance?.abbr || null), cs.map((p) => p.nick_name ?? null), cs.map((p) => int(p.power)),
      cs.map((p) => int(p.town_center_level)), cs.map((p) => int(p.x)), cs.map((p) => int(p.y)),
      cs.map((p) => isoTime(p.shield_endtime)), cs.map((p) => isoTime(p.burn_endtime)), cs.map((p) => p.avatar_url ?? null)]);
  return Number(r?.moved ?? 0);
}

export async function refreshPositions(pool: pg.Pool, { limit = Infinity } = {}): Promise<string> {
  const boards = await boardPlayers();
  const { uids: all, added } = await targets(pool, boards);
  const uids = all.slice(0, limit);
  if (!uids.length) return "positions: nobody to look up";
  let onMap = 0, offMap = 0, moved = 0, failed = 0, scrambled = 0;
  const pending = new Set<number>();
  let wait = 0;

  const lookup = async (batch: number[]) => {
    let data: ApiPlayers;
    try {
      ({ data } = await apiGet<ApiPlayers>(`/players?ids=${batch.join(",")}&id_type=uid&include=base`));
    } catch (err) {
      failed += batch.length;
      console.warn(`positions batch of ${batch.length}: ${err instanceof Error ? err.message : err}`);
      return;
    }
    const waiting = new Set(idsOf(data.pending));
    for (const id of waiting) pending.add(id);
    wait = Math.max(wait, retryAfter(data));
    // Only players still in this kingdom count; someone who moved kingdom is a miss like a removed city.
    const found: Found[] = (data.players ?? []).filter((p) => p.ok !== false && p.player && (p.player.kid == null || int(p.player.kid) === KID))
      .map((p) => ({ uid: int(p.player!.uid ?? p.uid)!, at: isoTime(p.cached_at) ?? new Date().toISOString(), p: p.player! }))
      .filter((f) => f.uid != null);
    if (await lookupsScrambled(pool, found.map((f) => ({ uid: f.uid, town_center_level: f.p.town_center_level })))) {
      scrambled++; // random values, positions included: store nothing and don't count it as a check
      for (const id of batch) pending.delete(id);
      return;
    }
    moved += await store(pool, found);
    const hit = new Set(found.filter((f) => int(f.p.x) != null && int(f.p.y) != null).map((f) => f.uid));
    for (const id of hit) pending.delete(id);
    const missed = batch.filter((id) => !hit.has(id) && !waiting.has(id));
    onMap += hit.size;
    offMap += missed.length;
    await pool.query(
      `UPDATE roster.players SET last_checked = now(),
         last_found = CASE WHEN uid = ANY($1::bigint[]) THEN now() ELSE last_found END,
         misses = CASE WHEN uid = ANY($1::bigint[]) THEN 0 ELSE misses + 1 END
       WHERE uid = ANY($2::bigint[])`, [[...hit], [...hit, ...missed]]);
  };

  for (let i = 0; i < uids.length; i += BATCH) {
    if (i) await sleep(PAUSE_MS);
    await lookup(uids.slice(i, i + BATCH));
    // Every player comes from the same source, so don't spend the rest of the requests on more of it.
    if (scrambled >= MAX_SCRAMBLED) throw new Error(`stopped after ${i + BATCH} players: MightPulse is serving scrambled data (nothing from those batches was stored)`);
  }
  // Players MightPulse was still looking up: ask once more (anyone still pending is asked next pass).
  const retry = [...pending];
  const pendingBefore = retry.length;
  if (retry.length) {
    await sleep(Math.min(60, Math.max(15, wait)) * 1000);
    pending.clear();
    for (let i = 0; i < retry.length; i += BATCH) {
      await sleep(PAUSE_MS);
      await lookup(retry.slice(i, i + BATCH));
    }
  }
  // History older than 90 days keeps one row per player per week (the last of each week).
  const { rowCount: thinned } = await pool.query(
    `DELETE FROM roster.player_days d WHERE d.day < current_date - 90 AND EXISTS (
       SELECT 1 FROM roster.player_days n WHERE n.uid = d.uid AND date_trunc('week', n.day) = date_trunc('week', d.day) AND n.day > d.day)`);
  const extra = [
    `${added} newly found`, `${boards.size} on the leaderboards`, `${offMap} with no city`,
    pendingBefore && `${pendingBefore} pending, ${pending.size} still pending`, failed && `${failed} failed`,
    scrambled && `${scrambled} batches skipped as scrambled`,
    thinned && `${thinned} old history rows thinned`,
  ].filter(Boolean).join(", ");
  return `positions: ${onMap} cities on the map from ${uids.length} players looked up, ${moved} moved (${extra})`;
}
