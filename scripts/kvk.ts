// Store KvK matchup, daily prep scores and prep-point rankings (players and alliances, both kingdoms).
// Needs a Mighty key; with a free key it checks /v1/usage (free) and exits without spending requests.
// Safe to run hourly: finished days that are already stored as final are not fetched again.
//   npm run kvk
// Cost per run during prep: ~2 + 2 per unfinished phase (overall + today), well under 20.
// Once there's an opponent, the first run of each tracking day also takes full rosters of the
// opponent's top OPPONENT_TOP alliances (lib/fullRosters.ts, ~100 requests each, ~1,500 a day).
import type pg from "pg";
import { closeDb, db } from "../lib/db.ts";
import { KID, OPPONENT_TOP } from "../lib/config.ts";
import { fullRosters, topAlliances } from "../lib/fullRosters.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { ApiError, apiGet } from "../lib/mightpulse.ts";

type Matchup = { season?: number; stage?: string; bye?: boolean; kingdom?: { kid?: number }; opponent?: { kid?: number } | null };
type Scores = {
  season?: number; score?: number; opponent_score?: number;
  days?: { day: number; name?: string; status?: string; kingdom_score?: number; opponent_score?: number; begin_ts?: number; end_ts?: number }[];
};
type RankRow = {
  rank?: number; pair_rank?: number; governor_id?: number | null; uid?: number; nick_name?: string; kid?: number;
  aid?: number; alliance_abbr?: string; abbr?: string; name?: string; score?: number; power?: number; avatar_url?: string | null;
};
type Ranks = { season?: number; phase?: string; phases?: string[]; current_day?: number; final?: boolean; updated_at?: string; rows?: RankRow[] };

/** How many alliances' points are kept with each reading, from both kingdoms together. */
const PROGRESS_ALLIANCES = 40;

const ts = (s?: number) => (s ? new Date(s * 1000).toISOString() : null);
const is404 = (err: unknown) => err instanceof ApiError && err.status === 404;

async function storeRanks(pool: pg.Pool, season: number, type: "players" | "alliances", phase: string, r: Ranks): Promise<number> {
  const rows = (r.rows ?? []).filter((x) => (type === "players" ? x.uid : x.aid) != null);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM roster.kvk_ranks WHERE season=$1 AND kid=$2 AND type=$3 AND phase=$4", [season, KID, type, phase]);
    if (rows.length)
      await client.query(
        `INSERT INTO roster.kvk_ranks (season, kid, type, phase, entity, rank, pair_rank, score, power, nick_name,
           governor_id, row_kid, aid, abbr, name, avatar_url, final, updated_at)
         SELECT $1, $2, $3, $4, * FROM unnest($5::bigint[], $6::int[], $7::int[], $8::bigint[], $9::bigint[], $10::text[],
           $11::bigint[], $12::int[], $13::bigint[], $14::text[], $15::text[], $16::text[], $17::bool[], $18::timestamptz[])
         ON CONFLICT DO NOTHING`,
        [season, KID, type, phase,
          rows.map((x) => (type === "players" ? x.uid : x.aid)), rows.map((x) => x.rank ?? null), rows.map((x) => x.pair_rank ?? null),
          rows.map((x) => x.score ?? null), rows.map((x) => x.power ?? null), rows.map((x) => x.nick_name ?? null),
          rows.map((x) => x.governor_id ?? null), rows.map((x) => x.kid ?? null), rows.map((x) => x.aid ?? null),
          rows.map((x) => x.alliance_abbr ?? x.abbr ?? null), rows.map((x) => x.name ?? null), rows.map((x) => x.avatar_url ?? null),
          rows.map(() => r.final ?? false), rows.map(() => r.updated_at ?? new Date().toISOString())]);
    await client.query("COMMIT");
    return rows.length;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Points so far, kept each time they've moved, so the pace can be followed. The day scores are summed: `score` isn't always filled in while a day runs. */
async function storeProgress(pool: pg.Pool, season: number, s: Scores | null, alliances: RankRow[]): Promise<void> {
  const total = (own: number | undefined, days: (number | undefined)[]) => Math.max(own ?? 0, days.reduce<number>((a, b) => a + (b ?? 0), 0));
  const ours = total(s?.score, (s?.days ?? []).map((d) => d.kingdom_score)), theirs = total(s?.opponent_score, (s?.days ?? []).map((d) => d.opponent_score));
  if (!ours && !theirs) return;
  const rows = alliances.filter((a) => a.aid != null && a.score).slice(0, PROGRESS_ALLIANCES).map((a) => [a.aid, a.kid ?? null, a.alliance_abbr ?? a.abbr ?? null, a.score]);
  await pool.query(
    `INSERT INTO roster.kvk_progress (season, kid, taken_at, ours, theirs, alliances)
     SELECT $1, $2, now(), $3, $4, $5::jsonb
     WHERE NOT EXISTS (SELECT 1 FROM (SELECT ours, theirs FROM roster.kvk_progress WHERE season = $1 AND kid = $2 ORDER BY taken_at DESC LIMIT 1) l
                       WHERE l.ours = $3 AND l.theirs = $4)`,
    [season, KID, ours, theirs, JSON.stringify(rows)]);
}

/** The opponent's top alliances with full profiles, once per tracking day. Never fails the KvK run. */
async function opponentRosters(pool: pg.Pool, kid: number | undefined): Promise<string> {
  if (!kid || kid === KID) return "no opponent to snapshot";
  try {
    const top = await topAlliances(kid, OPPONENT_TOP);
    return (await fullRosters(pool, kid, top, `opponent #${kid}`)).message;
  } catch (err) {
    return `opponent #${kid} rosters: FAILED, ${err instanceof Error ? err.message : err}`;
  }
}

async function run(): Promise<{ ok: boolean; message: string }> {
  const pool = await db();
  const { data: usage } = await apiGet<{ mighty?: boolean }>("/usage"); // free call
  if (!usage.mighty) return { ok: true, message: "skipped: KvK data needs a Mighty key" };

  let matchup: Matchup;
  try {
    ({ data: matchup } = await apiGet<Matchup>(`/kingdoms/${KID}/kvk`));
  } catch (err) {
    if (is404(err)) return { ok: true, message: "no KvK matchup for this kingdom right now" };
    throw err;
  }
  const season = matchup.season;
  if (season == null) return { ok: true, message: "no KvK season in the response" };
  if (matchup.bye) {
    await pool.query(
      `INSERT INTO roster.kvk_matchups (season, kid, opponent, stage, bye) VALUES ($1,$2,NULL,$3,true)
       ON CONFLICT (season, kid) DO UPDATE SET stage = excluded.stage, bye = true, updated_at = now()`, [season, KID, matchup.stage ?? null]);
    return { ok: true, message: `season ${season}: bye, no opponent` };
  }

  let scores: Scores | null = null;
  try { ({ data: scores } = await apiGet<Scores>(`/kingdoms/${KID}/kvk/scores`)); } catch (err) { if (!is404(err)) throw err; }
  await pool.query(
    `INSERT INTO roster.kvk_matchups (season, kid, opponent, stage, bye, score, opponent_score) VALUES ($1,$2,$3,$4,false,$5,$6)
     ON CONFLICT (season, kid) DO UPDATE SET opponent = excluded.opponent, stage = excluded.stage, bye = false,
       score = excluded.score, opponent_score = excluded.opponent_score, updated_at = now()`,
    [season, KID, matchup.opponent?.kid ?? null, matchup.stage ?? null, scores?.score ?? null, scores?.opponent_score ?? null]);
  const opp = await opponentRosters(pool, matchup.opponent?.kid);
  for (const d of scores?.days ?? [])
    await pool.query(
      `INSERT INTO roster.kvk_days (season, kid, day, name, status, kingdom_score, opponent_score, begin_at, end_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (season, kid, day) DO UPDATE SET name = excluded.name, status = excluded.status,
         kingdom_score = excluded.kingdom_score, opponent_score = excluded.opponent_score,
         begin_at = excluded.begin_at, end_at = excluded.end_at, updated_at = now()`,
      [season, KID, d.day, d.name ?? null, d.status ?? null, d.kingdom_score ?? null, d.opponent_score ?? null, ts(d.begin_ts), ts(d.end_ts)]);

  // Prep rankings. "pair" scope is the in-game board: top 100 across both kingdoms.
  const q = (type: string, phase: string) => `/kingdoms/${KID}/kvk/ranks?type=${type}&phase=${phase}&scope=pair&limit=100`;
  const ranks = async (type: string, phase: string): Promise<Ranks | null> => {
    try { return (await apiGet<Ranks>(q(type, phase))).data; } catch (err) { if (is404(err)) return null; throw err; }
  };
  // The scores can be published before the boards, and a missed reading can't be fetched later, so it's
  // saved whether or not there are rankings, and even if fetching them fails.
  let allOverall: Ranks | null = null;
  try {
    allOverall = await ranks("alliances", "overall");
  } finally {
    await storeProgress(pool, season, scores, allOverall?.rows ?? []);
  }
  if (allOverall) await storeRanks(pool, season, "alliances", "overall", allOverall);
  const overall = await ranks("players", "overall");
  const where = `season ${season} vs #${matchup.opponent?.kid}, stage ${matchup.stage}`;
  if (!overall) return { ok: true, message: `${where}: no prep rankings yet, ${scores ? "scores published" : "no scores yet"}; ${opp}` };
  const done: string[] = [`overall ${await storeRanks(pool, season, "players", "overall", overall)}`];

  const { rows: finals } = await pool.query<{ phase: string; type: string }>(
    "SELECT DISTINCT phase, type FROM roster.kvk_ranks WHERE season=$1 AND kid=$2 AND final", [season, KID]);
  const isFinal = (type: string, phase: string) => finals.some((f) => f.phase === phase && f.type === type);
  for (const phase of (overall.phases ?? []).filter((p) => p.startsWith("day_"))) {
    for (const type of ["players", "alliances"] as const) {
      if (isFinal(type, phase)) continue;
      try {
        const { data } = await apiGet<Ranks>(q(type, phase));
        const n = await storeRanks(pool, season, type, phase, data);
        if (type === "players") done.push(`${phase} ${n}${data.final ? " (final)" : ""}`);
      } catch (err) {
        if (!is404(err)) throw err;
      }
    }
  }
  return { ok: true, message: `${where}: player rows ${done.join(", ")}; ${opp}` };
}

try {
  const { message } = await run();
  console.log(message);
  await writeLastRun("kvk", { ok: true, message });
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`KvK failed: ${message}`);
  await writeLastRun("kvk", { ok: false, message }).catch(() => {});
  process.exitCode = 1;
} finally {
  await closeDb();
}
