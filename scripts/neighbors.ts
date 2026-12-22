// Daily: stats and the top 100 of two leaderboards for our kingdom and every kingdom within
// NEIGHBOR_RANGE numbers of it (likely KvK opponents: KvK pairs kingdoms of about the same age, and
// kingdoms open in number order), plus the current season's KvK pairs, and a basic roster (power,
// TC, kills, rank) of each neighbour's top NEIGHBOR_ALLIANCES alliances so their players can be browsed.
//   node scripts/neighbors.ts            skip kingdoms already stored today
//   node scripts/neighbors.ts --force    fetch them again
// Every leaderboard's top scores are kept per kingdom too (roster.kingdom_tops), and ours in full.
// Cost: 2-3 requests per kingdom (~75-110 a day) + 1 for the pairs + 1 per neighbour alliance (~360 a day).
import { closeDb, db } from "../lib/db.ts";
import { int, storeWatched } from "../lib/collect.ts";
import { KID, NEIGHBOR_ALLIANCES, NEIGHBOR_RANGE } from "../lib/config.ts";
import { dayKey } from "../lib/days.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { ApiError, apiGet, type ApiAlliance } from "../lib/mightpulse.ts";
import { BOARDS as ALL_BOARDS } from "../lib/boards.ts";
import { fetchBoards, storeLeaderboards, storeTops } from "../lib/boardStore.ts";
import { storeKingdomStats } from "../lib/kingdomStats.ts";

const force = process.argv.includes("--force");

type Kingdom = Record<string, unknown> & {
  kid?: number; opened_on?: string | null; player_count?: number; active_7d?: number; alliance_count?: number;
  power?: number; power_rank?: number; power_gain_7d?: number; tc_pushers_7d?: number;
};
type Pairs = { season?: number; matchups?: Record<string, unknown>[]; pairs?: Record<string, unknown>[] };

const BOARDS = ["alliance_power", "personal_power"] as const;
let rostersOk = 0, rostersFailed = 0;

async function storePairs(pool: Awaited<ReturnType<typeof db>>): Promise<string> {
  let data: Pairs;
  try { ({ data } = await apiGet<Pairs>("/kvk/matchups")); } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) return `KvK pairs: none (${err.status})`;
    throw err;
  }
  const list = data.matchups ?? data.pairs ?? [];
  const kidOf = (v: unknown) => int(typeof v === "object" && v ? (v as { kid?: unknown }).kid : v);
  const rows: { season: number; kid: number; opp: number | null; stage: string | null }[] = [];
  for (const m of list) {
    const season = int(m.season ?? data.season);
    const a = kidOf(m.kingdom ?? m.kid ?? m.home), b = kidOf(m.opponent ?? m.opponent_kid ?? m.away);
    if (season == null || a == null) continue;
    const stage = typeof m.stage === "string" ? m.stage : null;
    rows.push({ season, kid: a, opp: b, stage });
    if (b != null) rows.push({ season, kid: b, opp: a, stage });
  }
  // The response shape isn't documented in detail; report its keys so a mismatch is easy to fix.
  if (!rows.length) return `KvK pairs: none read (keys: ${Object.keys(data).join(", ")}; first: ${JSON.stringify(list[0] ?? null).slice(0, 200)})`;
  await pool.query(
    `INSERT INTO roster.kvk_pairs (season, kid, opponent, stage)
     SELECT * FROM unnest($1::int[], $2::int[], $3::int[], $4::text[])
     ON CONFLICT (season, kid) DO UPDATE SET opponent = excluded.opponent, stage = excluded.stage, updated_at = now()`,
    [rows.map((r) => r.season), rows.map((r) => r.kid), rows.map((r) => r.opp), rows.map((r) => r.stage)]);
  return `KvK pairs: ${rows.length} kingdoms in season ${rows[0].season}`;
}

/** Basic rosters of a neighbour's top alliances (skipping any already stored today). */
async function storeRosters(pool: Awaited<ReturnType<typeof db>>, kid: number, aids: number[]): Promise<{ ok: number; failed: number }> {
  const today = dayKey(new Date());
  const { rows } = await pool.query<{ aid: string; taken_at: string }>(
    `SELECT aid, max(taken_at) AS taken_at FROM roster.watch_snapshots
     WHERE aid = ANY($1::bigint[]) AND taken_at > now() - interval '2 days' GROUP BY aid`, [aids]);
  const done = new Set(rows.filter((r) => dayKey(r.taken_at) === today).map((r) => Number(r.aid)));
  let ok = 0, failed = 0;
  const queue = aids.filter((a) => !done.has(a));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let aid = queue.shift(); aid; aid = queue.shift()) {
      try {
        const { data } = await apiGet<ApiAlliance>(`/alliances/${aid}?include=info,roster&wait=30`);
        if (int(data.alliance?.aid) !== aid) throw new Error(`asked for ${aid}, got ${data.alliance?.aid}`);
        const now = new Date();
        now.setMilliseconds(0);
        if (await storeWatched(pool, aid, data, now.toISOString(), "daily", kid)) ok++;
      } catch {
        failed++;
      }
    }
  }));
  return { ok, failed };
}

async function storeKingdom(pool: Awaited<ReturnType<typeof db>>, kid: number, day: string): Promise<boolean> {
  let k: Kingdom;
  try {
    const { data } = await apiGet<Kingdom & { kingdom?: Kingdom }>(`/kingdoms/${kid}`);
    k = data.kingdom ?? data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return false; // not opened yet
    throw err;
  }
  const all = await fetchBoards(kid, kid === KID ? ALL_BOARDS.map((b) => b.key) : BOARDS);
  const boards = { alliance_power: all.get("alliance_power") ?? [], personal_power: all.get("personal_power") ?? [] };
  const now = new Date();
  now.setMilliseconds(0);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO roster.kingdom_days (kid, day, taken_at, opened_on, player_count, active_7d, alliance_count, power,
         power_rank, power_gain_7d, tc_pushers_7d, data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (kid, day) DO UPDATE SET taken_at = excluded.taken_at, opened_on = excluded.opened_on,
         player_count = excluded.player_count, active_7d = excluded.active_7d, alliance_count = excluded.alliance_count,
         power = excluded.power, power_rank = excluded.power_rank, power_gain_7d = excluded.power_gain_7d,
         tc_pushers_7d = excluded.tc_pushers_7d, data = excluded.data`,
      [kid, day, now.toISOString(), k.opened_on ?? null, int(k.player_count), int(k.active_7d), int(k.alliance_count),
        int(k.power), int(k.power_rank), int(k.power_gain_7d), int(k.tc_pushers_7d), JSON.stringify(k)]);
    await storeKingdomStats(client, [{ ...k, kid }], now);
    await storeTops(client, kid, day, all);
    await client.query("DELETE FROM roster.kingdom_board_rows WHERE kid = $1 AND day = $2", [kid, day]);
    for (const b of BOARDS) {
      const rows = boards[b].map((r, i) => ({ ...r, rank: int(r.rank) ?? i + 1 }));
      if (!rows.length) continue;
      await client.query(
        `INSERT INTO roster.kingdom_board_rows (kid, day, board, rank, entity, abbr, name, score)
         SELECT $1, $2, $3, * FROM unnest($4::int[], $5::bigint[], $6::text[], $7::text[], $8::bigint[])
         ON CONFLICT DO NOTHING`,
        [kid, day, b, rows.map((r) => r.rank), rows.map((r) => int(b === "alliance_power" ? r.aid : r.uid)),
          rows.map((r) => r.abbr ?? r.alliance_abbr ?? null), rows.map((r) => r.name ?? r.nick_name ?? null),
          rows.map((r) => int(r.score))]);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  if (kid === KID) await storeLeaderboards(pool, all, now);
  else {
    const aids = boards.alliance_power.slice(0, NEIGHBOR_ALLIANCES).map((r) => int(r.aid)).filter((a): a is number => a != null);
    const r = await storeRosters(pool, kid, aids);
    rostersOk += r.ok;
    rostersFailed += r.failed;
  }
  return true;
}

async function run(): Promise<{ ok: boolean; message: string }> {
  if (!process.env.MIGHTPULSE_KEY?.trim()) throw new Error("MIGHTPULSE_KEY is not set");
  const pool = await db();
  const day = dayKey(new Date());
  const { rows: have } = await pool.query<{ kid: number }>("SELECT kid FROM roster.kingdom_days WHERE day = $1", [day]);
  const done = new Set(have.map((r) => r.kid));
  const kids = Array.from({ length: NEIGHBOR_RANGE * 2 + 1 }, (_, i) => KID - NEIGHBOR_RANGE + i)
    .filter((k) => k > 0 && (force || !done.has(k)));

  let stored = 0, absent = 0;
  const errors: string[] = [];
  for (const kid of kids) {
    try {
      if (await storeKingdom(pool, kid, day)) stored++; else absent++;
    } catch (err) {
      errors.push(`#${kid}: ${err instanceof Error ? err.message : err}`);
    }
  }
  // Kingdoms already stored today still get their alliance rosters if those are missing (a retry, or a
  // run that stopped part-way); storeRosters skips any alliance already done today.
  const { rows: tops } = await pool.query<{ kid: number; entity: string }>(
    `SELECT kid, entity FROM roster.kingdom_board_rows WHERE day = $1 AND board = 'alliance_power' AND rank <= $2
       AND kid <> $3 AND entity IS NOT NULL AND NOT (kid = ANY($4::int[]))`, [day, NEIGHBOR_ALLIANCES, KID, kids]);
  for (const kid of [...new Set(tops.map((t) => t.kid))]) {
    try {
      const r = await storeRosters(pool, kid, tops.filter((t) => t.kid === kid).map((t) => Number(t.entity)));
      rostersOk += r.ok;
      rostersFailed += r.failed;
    } catch (err) {
      errors.push(`#${kid} rosters: ${err instanceof Error ? err.message : err}`);
    }
  }
  let pairs: string;
  try { pairs = await storePairs(pool); } catch (err) { pairs = `KvK pairs: FAILED, ${err instanceof Error ? err.message : err}`; }
  const message = `neighbours: ${stored} kingdoms stored${absent ? `, ${absent} not open` : ""}, ` +
    `${rostersOk} alliance rosters${rostersFailed ? ` (${rostersFailed} failed)` : ""}` +
    `${!force && done.size ? `, ${done.size} already today` : ""}` +
    `${errors.length ? `, ${errors.length} FAILED (${errors.slice(0, 3).join("; ")})` : ""}; ${pairs}`;
  return { ok: errors.length <= kids.length / 5 && rostersFailed <= rostersOk, message };
}

try {
  const { ok, message } = await run();
  (ok ? console.log : console.error)(message);
  await writeLastRun("neighbors", { ok, message });
  if (!ok) process.exitCode = 1;
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Neighbours failed: ${message}`);
  await writeLastRun("neighbors", { ok: false, message }).catch(() => {});
  process.exitCode = 1;
} finally {
  await closeDb();
}
