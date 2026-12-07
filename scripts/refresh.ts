// Hourly refresh: the kingdom alliance board plus the basic roster of every tracked alliance and of
// the other top alliances (top WATCH_TOP by power). A basic roster costs 1 API request per alliance
// (full hero/gear/troop profiles cost 1 per member, so those stay in the daily scripts/snapshot.ts).
// Once per tracking day it also takes the census: a basic roster of every other alliance down to
// CENSUS_TOP, stored without avatars (about 85 requests a day).
//   npm run refresh                 refresh everything
//   npm run refresh -- --dry-run    fetch and print, store nothing
//   npm run refresh -- --census     take the census even if today's is done
// Also refreshes the kingdom's outposts (1 request), runs the daily away-member lookups (lib/away.ts; once per member per tracking day) and thins
// hourly detail older than KEEP_HOURLY_DAYS down to the last snapshot of each tracking day.
import type pg from "pg";
import { closeDb, db } from "../lib/db.ts";
import { backfillChanges, int, mergeMembers, recordChanges, store, type BoardRowIn } from "../lib/collect.ts";
import { ALLIANCES, CENSUS_TOP, KID, TRACKED_AIDS, WATCH_TOP } from "../lib/config.ts";
import { dayKey } from "../lib/days.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { apiGet, type ApiAlliance, type ApiBoard } from "../lib/mightpulse.ts";
import { trackAway } from "../lib/away.ts";
import { saveAvatars } from "../lib/avatars.ts";
import { refreshOutposts } from "../lib/outposts.ts";

const KEEP_HOURLY_DAYS = 14;
const KEEP_DAILY_CENSUS_DAYS = 90; // after this the census keeps one roster per alliance per week
const dryRun = process.argv.includes("--dry-run");
const forceCensus = process.argv.includes("--census");

const roster = (aid: number) => apiGet<ApiAlliance>(`/alliances/${aid}?include=info,roster&wait=30`);

/**
 * When the roster is from: the API serves a cached copy (often several minutes old, sometimes the same
 * copy two runs in a row), so stamp the snapshot with the copy's own time rather than ours. Returns
 * null when we already hold a snapshot at least that new, since storing it again would read as an hour
 * in which nobody's power changed.
 */
async function dataTime(pool: pg.Pool | null, a: ApiAlliance, fallback: string, latest: string): Promise<string | null> {
  const at = a.cached_at ? new Date(Math.round(a.cached_at) * 1000).toISOString() : fallback;
  if (!pool) return at;
  const { rows: [r] } = await pool.query<{ last: string | null }>(latest, [a.alliance?.aid ?? null]);
  return r?.last && new Date(r.last).getTime() >= new Date(at).getTime() - 60_000 ? null : at;
}
const LAST_OURS = "SELECT max(taken_at) AS last FROM roster.snapshots WHERE aid = $1";
const LAST_WATCH = "SELECT max(taken_at) AS last FROM roster.watch_snapshots WHERE aid = $1";

async function storeWatched(pool: pg.Pool, aid: number, a: ApiAlliance, takenAt: string,
  kind: "hourly" | "daily" = "hourly"): Promise<number> {
  const info = a.alliance ?? {};
  const members = mergeMembers(a);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [{ id }] } = await client.query<{ id: number }>(
      `INSERT INTO roster.watch_snapshots (taken_at, aid, abbr, name, power, member_count, power_rank, leader_name, kind)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [takenAt, aid, info.abbr ?? null, info.name ?? null, int(info.power), int(info.count) ?? members.length,
        int(info.power_rank), info.leader_name ?? null, kind]);
    await client.query(
      `INSERT INTO roster.watch_members (snapshot_id, uid, governor_id, nick_name, power, town_center_level, kills,
         alliance_rank, avatar_url)
       SELECT $1, * FROM unnest($2::bigint[], $3::bigint[], $4::text[], $5::bigint[], $6::int[], $7::bigint[],
         $8::int[], $9::text[])
       ON CONFLICT (snapshot_id, uid) DO NOTHING`,
      [id, members.map((m) => m.uid), members.map((m) => int(m.governor_id)), members.map((m) => m.nick_name ?? null),
        members.map((m) => int(m.power)), members.map((m) => int(m.town_center_level)), members.map((m) => int(m.kills)),
        members.map((m) => int(m.alliance_rank)), members.map(() => null)]); // avatars: roster.avatars
    await saveAvatars(client, members);
    await recordChanges(client, "watch", aid, id);
    await client.query("COMMIT");
    return members.length;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Keep every hourly snapshot for KEEP_HOURLY_DAYS days; older ones only the last of each tracking day.
 * Census rosters older than KEEP_DAILY_CENSUS_DAYS are thinned to the last of each week.
 */
async function prune(pool: pg.Pool): Promise<number> {
  const { rowCount } = await pool.query(
    `DELETE FROM roster.watch_snapshots WHERE kind = 'daily' AND taken_at < now() - make_interval(days => $1)
       AND id NOT IN (SELECT DISTINCT ON (aid, date_trunc('week', taken_at)) id FROM roster.watch_snapshots
                      WHERE kind = 'daily' ORDER BY aid, date_trunc('week', taken_at), taken_at DESC)`,
    [KEEP_DAILY_CENSUS_DAYS]);
  return (rowCount ?? 0) + await pruneHourly(pool);
}

async function pruneHourly(pool: pg.Pool): Promise<number> {
  const cutoff = new Date(Date.now() - KEEP_HOURLY_DAYS * 86_400_000).toISOString();
  let removed = 0;
  for (const [table, key, extra] of [
    ["roster.snapshots", "tag", "AND kind = 'roster'"], // daily full snapshots are always kept
    ["roster.watch_snapshots", "aid", "AND kind = 'hourly'"],
  ] as const) {
    const { rows } = await pool.query<{ id: number; k: string; taken_at: string }>(
      `SELECT id, ${key}::text AS k, taken_at FROM ${table} WHERE taken_at < $1 ${extra} ORDER BY taken_at`, [cutoff]);
    const last = new Map<string, number>();
    for (const r of rows) last.set(`${r.k} ${dayKey(r.taken_at)}`, r.id);
    // A day's last hourly roster is kept unless that day also has a full snapshot (which then serves).
    const keep = new Set(last.values());
    if (table === "roster.snapshots") {
      const { rows: full } = await pool.query<{ k: string; taken_at: string }>(
        "SELECT tag AS k, taken_at FROM roster.snapshots WHERE kind = 'full' AND taken_at < $1", [cutoff]);
      for (const f of full) keep.delete(last.get(`${f.k} ${dayKey(f.taken_at)}`) ?? -1);
    }
    const drop = rows.map((r) => r.id).filter((id) => !keep.has(id));
    if (drop.length) {
      await pool.query(`DELETE FROM ${table} WHERE id = ANY($1::bigint[])`, [drop]);
      removed += drop.length;
    }
  }
  return removed;
}

/** Once per tracking day: the basic roster of every alliance ranked WATCH_TOP+1 to CENSUS_TOP. */
async function census(pool: pg.Pool | null, boardRows: BoardRowIn[], takenAt: string):
  Promise<{ message: string; failed: number; total: number } | null> {
  if (pool && !forceCensus) {
    const { rows: [r] } = await pool.query<{ last: string | null }>(
      "SELECT max(taken_at) AS last FROM roster.watch_snapshots WHERE kind = 'daily'");
    if (r?.last && dayKey(r.last) === dayKey(takenAt)) return null;
  }
  const targets = boardRows.filter((r) => r.rank > WATCH_TOP && r.rank <= CENSUS_TOP && !TRACKED_AIDS.has(Number(r.aid)));
  let ok = 0, players = 0, failed = 0;
  const errors: string[] = [];
  // A few at a time: well under the API's per-minute limit, and done in well under a minute or two.
  const queue = [...targets];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let w = queue.shift(); w; w = queue.shift()) {
      try {
        const { data } = await roster(Number(w.aid));
        const n = mergeMembers(data).length;
        if (!n) throw new Error("no members");
        const at = await dataTime(pool, data, takenAt, LAST_WATCH);
        if (at && pool) await storeWatched(pool, Number(w.aid), data, at, "daily");
        ok++;
        players += n;
      } catch (err) {
        failed++;
        if (errors.length < 3) errors.push(`[${w.abbr}] ${err instanceof Error ? err.message : err}`);
      }
    }
  }));
  const more = failed > errors.length ? ` and ${failed - errors.length} more` : "";
  return {
    message: `census: ${ok}/${targets.length} alliances, ${players} players${failed ? ` (failed: ${errors.join(", ")}${more})` : ""}`,
    failed, total: targets.length,
  };
}

async function run(): Promise<{ ok: boolean; message: string }> {
  if (!process.env.MIGHTPULSE_KEY?.trim()) throw new Error("MIGHTPULSE_KEY is not set. Add it to web/.env.local");
  const pool = dryRun ? null : await db();

  const { data: board } = await apiGet<ApiBoard>(`/kingdoms/${KID}/ranks?board=alliance_power&limit=${CENSUS_TOP}`);
  const boardRows: BoardRowIn[] = (board.boards?.find((b) => b.key === "alliance_power")?.rows ?? [])
    .map((r, i) => ({ ...r, rank: int(r.rank) ?? i + 1 }))
    .filter((r) => r.aid != null);
  if (!boardRows.length) throw new Error("the kingdom board came back empty");
  const watched = boardRows.filter((r) => r.rank <= WATCH_TOP && !TRACKED_AIDS.has(Number(r.aid)));

  const now = new Date();
  now.setMilliseconds(0);
  const takenAt = now.toISOString();
  const results: string[] = [];
  let failed = 0;
  if (pool) { // first run after roster_changes was added: fill it from the stored history
    const filled = await backfillChanges(pool);
    if (filled) results.push(`backfilled ${filled} roster changes`);
  }

  for (const t of ALLIANCES) {
    try {
      const { data } = await roster(t.aid);
      const members = mergeMembers(data);
      if (int(data.alliance?.aid) !== t.aid) throw new Error(`asked for ${t.aid}, got ${data.alliance?.aid}`);
      if (!members.length) throw new Error("no members in the API response");
      const at = await dataTime(pool, data, takenAt, LAST_OURS);
      if (!at) { results.push(`${t.tag}: no newer data yet`); continue; }
      // The stored kingdom board keeps its usual 30 rows; the deeper board only picks census alliances.
      if (pool) await store(pool, t, data, members, boardRows.slice(0, 30), at, "roster");
      results.push(`${t.tag}: ${members.length}`);
    } catch (err) {
      failed++;
      results.push(`${t.tag}: FAILED, ${err instanceof Error ? err.message : err}`);
    }
  }

  let watchedOk = 0;
  for (const w of watched) {
    try {
      const { data } = await roster(Number(w.aid));
      if (!mergeMembers(data).length) throw new Error("no members");
      const at = await dataTime(pool, data, takenAt, LAST_WATCH);
      if (at && pool) await storeWatched(pool, Number(w.aid), data, at);
      watchedOk++;
    } catch (err) {
      failed++;
      results.push(`[${w.abbr}]: FAILED, ${err instanceof Error ? err.message : err}`);
    }
  }
  results.push(`${watchedOk}/${watched.length} other top alliances`);

  try { results.push(await refreshOutposts(pool)); } catch (err) {
    failed++;
    results.push(`outposts: FAILED, ${err instanceof Error ? err.message : err}`);
  }

  const c = await census(pool, boardRows, takenAt);
  if (c) {
    results.push(c.message);
    // A few alliances missing from a day's census is fine; most of it failing is not.
    if (c.failed > c.total / 10) failed++;
  }

  if (pool) {
    try { results.push(await trackAway(pool)); } catch (err) {
      failed++;
      results.push(`away members: FAILED, ${err instanceof Error ? err.message : err}`);
    }
    const removed = await prune(pool);
    if (removed) results.push(`pruned ${removed} old hourly snapshots`);
  }
  return { ok: failed === 0, message: results.join("; ") };
}

try {
  const { ok, message } = await run();
  (ok ? console.log : console.error)(message);
  if (!dryRun) await writeLastRun("refresh", { ok, message });
  if (!ok) process.exitCode = 1;
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Refresh failed: ${message}`);
  if (!dryRun) await writeLastRun("refresh", { ok: false, message }).catch(() => {});
  process.exitCode = 1;
} finally {
  await closeDb();
}
