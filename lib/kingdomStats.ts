// Collect every kingdom's stats (roster.kingdom_stats) so kingdoms can be compared with others of the
// same age, and the KvK prep scores of last season's pairs (roster.kvk_results) to learn what wins.
import type pg from "pg";
import { KID } from "./config.ts";
import { int } from "./collect.ts";
import { dayKey } from "./days.ts";
import { ApiError, apiGet } from "./mightpulse.ts";

export type ApiKingdom = Record<string, unknown> & { kid?: number };

/** Column → the API fields that may hold it. Everything from top_players down is a top-100 total. */
const FIELDS: [column: string, ...fields: string[]][] = [
  ["located", "located"], ["player_count", "player_count"], ["active_7d", "active_7d"], ["active_30d", "active_30d"],
  ["alliance_count", "alliance_count"], ["power", "power"], ["power_rank", "power_rank"],
  ["power_gain_7d", "power_gain_7d"], ["tc_pushers_7d", "tc_pushers_7d"],
  ["top_players", "gov_power"], ["top_alliances", "alliance_power"], ["kills", "kills"], ["alliance_kills", "alliance_kills"],
  ["heroes", "hero_total"], ["troops", "troop_power"], ["buildings", "building_power"], ["research", "research_power", "science_power"],
  ["hero_gear", "hero_equip"], ["gov_gear", "governor_gear_power", "lord_equip"], ["charms", "governor_charm_power", "lord_gem"],
  ["pets", "pet_power"], ["masters", "master_power"], ["mystic_trial", "mystic_trial"],
];
export const STAT_COLUMNS = FIELDS.map((f) => f[0]);

/** SQL giving the same columns from a stored kingdom response (roster.kingdom_days.data). */
export const STATS_FROM_JSON = FIELDS.map(([c, ...fs]) => `COALESCE(${fs.map((f) => `(data->>'${f}')::numeric`).join(", ")})::bigint AS ${c}`).join(", ");

const usable = (k: ApiKingdom) => int(k.kid) != null && int(k.gov_power) != null && !!k.opened_on;

export async function storeKingdomStats(q: pg.Pool | pg.PoolClient, kingdoms: ApiKingdom[], at = new Date()): Promise<number> {
  const rows = kingdoms.filter(usable);
  if (!rows.length) return 0;
  await q.query(
    `INSERT INTO roster.kingdom_stats (day, taken_at, kid, opened_on, ${STAT_COLUMNS.join(", ")})
     SELECT $1, $2, * FROM unnest($3::int[], $4::date[], ${STAT_COLUMNS.map((_, i) => `$${i + 5}::bigint[]`).join(", ")})
     ON CONFLICT (kid, day) DO UPDATE SET taken_at = excluded.taken_at, opened_on = excluded.opened_on,
       ${STAT_COLUMNS.map((c) => `${c} = excluded.${c}`).join(", ")}`,
    [dayKey(at), at.toISOString(), rows.map((k) => int(k.kid)), rows.map((k) => String(k.opened_on).slice(0, 10)),
      ...FIELDS.map(([, ...fs]) => rows.map((k) => fs.map((f) => int(k[f])).find((v) => v != null) ?? null))]);
  return rows.length;
}

/** Kingdoms this close to our number are read every day, the rest once a week. */
const NEAR = 150;
const WEEK = 7;
/** Requests to leave for the other jobs until the daily allowance resets at 00:00 UTC. */
const RESERVE = 2_500;
const GAP_MS = 250; // between requests: 240 a minute, under the Mighty limit of 360 with room for the hourly job
const KEEP_DAILY = 60; // days of daily readings; older ones are thinned to one a week

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The array of kingdoms in a list response, whatever it's called. */
const kingdomsIn = (d: Record<string, unknown>): ApiKingdom[] =>
  (Object.values(d).find((v) => Array.isArray(v) && v.length && int((v[0] as ApiKingdom)?.kid) != null) as ApiKingdom[] | undefined) ?? [];

/** Every kingdom in MightPulse's list, page by page (96 is the most it allows). */
async function listKingdoms(gap: number): Promise<ApiKingdom[]> {
  const all = new Map<number, ApiKingdom>();
  for (let page = 1; page <= 250; page++) {
    const { data } = await apiGet<Record<string, unknown>>(`/kingdoms?page=${page}&size=96`);
    const before = all.size;
    for (const k of kingdomsIn(data)) all.set(int(k.kid)!, k);
    if (all.size === before) break; // past the last page
    await sleep(gap);
  }
  return [...all.values()];
}

/** Run `work` over `items`, starting one every `gap` ms and stopping early when `stop` says so. */
async function paced<T>(items: T[], gap: number, stop: () => boolean, work: (item: T) => Promise<void>): Promise<void> {
  const running = new Set<Promise<void>>();
  for (const item of items) {
    if (stop()) break;
    const p: Promise<void> = work(item).finally(() => running.delete(p));
    running.add(p);
    if (running.size >= 8) await Promise.race(running);
    await sleep(gap);
  }
  await Promise.all(running);
}

export async function collectKingdoms(pool: pg.Pool, { gap = GAP_MS, force = false } = {}): Promise<{ ok: boolean; message: string }> {
  const list = await listKingdoms(gap);
  if (!list.length) return { ok: false, message: "kingdoms: FAILED, the kingdom list came back empty" };
  const today = dayKey(new Date());
  // If the list already carries the numbers, that's everyone for a few dozen requests.
  const full = list.filter(usable);
  let stored = 0;
  for (let i = 0; i < full.length; i += 500) stored += await storeKingdomStats(pool, full.slice(i, i + 500));
  const have = new Set(full.map((k) => int(k.kid)!));

  const { rows } = await pool.query<{ kid: number; day: string }>("SELECT kid, max(day)::text AS day FROM roster.kingdom_stats GROUP BY kid");
  const last = new Map(rows.map((r) => [r.kid, r.day]));
  const age = (kid: number) => (last.has(kid) ? (Date.parse(today) - Date.parse(last.get(kid)!)) / 86_400_000 : Infinity);
  // The weekly ones take turns (a seventh each day), and anyone missed for over a week is due anyway.
  const turn = Math.floor(Date.parse(today) / 86_400_000) % WEEK;
  const isDue = (kid: number) => age(kid) > WEEK || (age(kid) >= 1 && (Math.abs(kid - KID) <= NEAR || kid % WEEK === turn));
  const due = list.map((k) => int(k.kid)!).filter((kid) => !have.has(kid) && (force || isDue(kid)))
    .sort((a, b) => Math.abs(a - KID) - Math.abs(b - KID)); // nearest first, in case the allowance runs out
  let failed = 0, asked = 0, empty = 0, left: number | null = null, error = "";
  let batch: ApiKingdom[] = [];
  await paced(due, gap, () => (left != null && left < RESERVE) || (failed >= 10 && failed > asked / 2), async (kid) => {
    asked++;
    try {
      const { data, remainingDay } = await apiGet<ApiKingdom & { kingdom?: ApiKingdom }>(`/kingdoms/${kid}`);
      left = remainingDay ?? left;
      const k = data.kingdom && typeof data.kingdom === "object" ? data.kingdom : data;
      if (!usable(k)) { empty++; return; }
      batch.push(k);
      if (batch.length >= 50) { const b = batch; batch = []; stored += await storeKingdomStats(pool, b); }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) { empty++; return; }
      failed++;
      error ||= err instanceof Error ? err.message : String(err);
    }
  });
  stored += await storeKingdomStats(pool, batch);
  await pool.query(
    `DELETE FROM roster.kingdom_stats s WHERE s.day < current_date - ${KEEP_DAILY} AND EXISTS (SELECT 1 FROM roster.kingdom_stats n
       WHERE n.kid = s.kid AND date_trunc('week', n.day) = date_trunc('week', s.day) AND n.day > s.day)`);
  const skipped = due.length - asked;
  return {
    ok: failed <= Math.max(5, asked / 10),
    message: `kingdoms: ${stored} of ${list.length} read today${full.length ? ` (${full.length} from the list)` : ""}` +
      `${empty ? `, ${empty} without data` : ""}${skipped ? `, ${skipped} left for tomorrow` : ""}${failed ? `, ${failed} FAILED (${error})` : ""}` +
      `${left != null ? `; daily requests left: ${left}` : ""}`,
  };
}

type Scores = { season?: number; opponent?: number; score?: number; opponent_score?: number; days?: { day?: number; status?: string; kingdom_score?: number; opponent_score?: number }[] };

/** Prep scores of every pair in the newest season, once a day until each is final. */
export async function collectKvkResults(pool: pg.Pool, { gap = GAP_MS } = {}): Promise<string> {
  const { rows: pairs } = await pool.query<{ season: number; kid: number; opponent: number }>(
    `SELECT p.season, p.kid, p.opponent FROM roster.kvk_pairs p LEFT JOIN roster.kvk_results r ON r.season = p.season AND r.kid = p.kid
     WHERE p.season = (SELECT max(season) FROM roster.kvk_pairs) AND p.opponent > p.kid
       AND (r.kid IS NULL OR (NOT r.final AND r.checked_at < now() - interval '18 hours'))
     ORDER BY p.kid DESC`); // newest kingdoms first: closest to what we'll face
  if (!pairs.length) return "KvK results: nothing to fetch";
  let ok = 0, none = 0, failed = 0, left: number | null = null;
  // Nothing published for the first 25 pairs means nothing is published at all.
  await paced(pairs, gap, () => (ok === 0 && none + failed >= 25) || failed >= 25 || (left != null && left < RESERVE), async (p) => {
    try {
      const { data, remainingDay } = await apiGet<Scores>(`/kingdoms/${p.kid}/kvk/scores`);
      left = remainingDay ?? left;
      if (int(data.season) !== p.season) { none++; return; }
      const days = data.days ?? [];
      const final = days.length >= 5 && days.every((d) => /ended/i.test(d.status ?? ""));
      await pool.query(
        `INSERT INTO roster.kvk_results (season, kid, opponent, score, opponent_score, days, final) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (season, kid) DO UPDATE SET opponent = excluded.opponent, score = excluded.score, opponent_score = excluded.opponent_score,
           days = excluded.days, final = excluded.final, checked_at = now()`,
        [p.season, p.kid, int(data.opponent) ?? p.opponent, int(data.score), int(data.opponent_score),
          JSON.stringify(days.map((d) => [int(d.day), int(d.kingdom_score), int(d.opponent_score)])), final]);
      ok++;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) none++; else failed++;
    }
  });
  return `KvK results, season ${pairs[0].season}: ${ok} of ${pairs.length} pairs${none ? `, ${none} not published` : ""}${failed ? `, ${failed} failed` : ""}`;
}
