// Fetch a kingdom's leaderboards and keep them: ours in full, one row per board per tracking day
// (roster.leaderboards), other kingdoms' as a summary (roster.kingdom_tops). Used by the map pass
// (every 6 hours, ours only) and the daily neighbours job.
import type pg from "pg";
import { BOARDS, isAllianceBoard } from "./boards.ts";
import { int } from "./collect.ts";
import { dayKey } from "./days.ts";
import { apiGet } from "./mightpulse.ts";

export type BoardRow = {
  rank?: number; aid?: number; uid?: number; abbr?: string | null; alliance_abbr?: string | null;
  name?: string | null; nick_name?: string | null; score?: number | string | null;
};
export type Boards = Map<string, BoardRow[]>;
type ApiBoards = { boards?: { key: string; rows?: BoardRow[] }[] };

const read = (d: ApiBoards, into: Boards) => {
  for (const b of d.boards ?? []) if (b.rows?.length) into.set(b.key, b.rows);
};
let oneCall = true; // until a call without `board` turns out not to return them all

/**
 * A kingdom's boards: all in one request, plus one request for each of `need` it left out (boards
 * nobody is on yet stay missing). Problems with single boards are warned about, not thrown.
 */
export async function fetchBoards(kid: number, need: readonly string[]): Promise<Boards> {
  const out: Boards = new Map();
  if (oneCall) {
    read((await apiGet<ApiBoards>(`/kingdoms/${kid}/ranks?limit=100`)).data, out);
    if (out.size < 5) oneCall = false;
  }
  for (const board of need.filter((k) => !out.has(k))) {
    try { read((await apiGet<ApiBoards>(`/kingdoms/${kid}/ranks?board=${board}&limit=100`)).data, out); } catch (err) {
      console.warn(`board ${board} of #${kid}: ${err instanceof Error ? err.message : err}`);
    }
  }
  return out;
}

const clean = (key: string, rows: BoardRow[]) => rows.map((r, i) => ({
  rank: int(r.rank) ?? i + 1, id: int(isAllianceBoard(key) ? r.aid : r.uid), score: int(r.score),
  name: r.name ?? r.nick_name ?? null, abbr: r.abbr ?? r.alliance_abbr ?? null,
})).filter((r) => r.id != null).sort((a, b) => a.rank - b.rank);

/** Our kingdom's boards: the latest reading of each tracking day. Returns the number of boards kept. */
export async function storeLeaderboards(pool: pg.Pool, boards: Boards, at = new Date()): Promise<number> {
  const known = BOARDS.flatMap((b) => {
    const rows = clean(b.key, boards.get(b.key) ?? []);
    return rows.length ? [{ key: b.key as string, rows }] : [];
  });
  for (const b of known) await pool.query(
    `INSERT INTO roster.leaderboards (board, day, taken_at, ranks, entities, scores) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (board, day) DO UPDATE SET taken_at = excluded.taken_at, ranks = excluded.ranks,
       entities = excluded.entities, scores = excluded.scores WHERE excluded.taken_at >= roster.leaderboards.taken_at`,
    [b.key, dayKey(at), at.toISOString(), b.rows.map((r) => r.rank), b.rows.map((r) => r.id), b.rows.map((r) => r.score)]);
  // Names for anyone we haven't met elsewhere (the map pass keeps everyone's current).
  const people = new Map(known.filter((b) => !isAllianceBoard(b.key)).flatMap((b) => b.rows.map((r) => [r.id, { ...r, src: `board:${b.key}` }] as const)));
  if (people.size) await pool.query(
    `INSERT INTO roster.players (uid, source, nick_name) SELECT * FROM unnest($1::bigint[], $2::text[], $3::text[])
     ON CONFLICT (uid) DO UPDATE SET nick_name = excluded.nick_name WHERE roster.players.nick_name IS NULL`,
    [[...people.keys()], [...people.values()].map((p) => p.src), [...people.values()].map((p) => p.name)]);
  const allies = new Map(known.filter((b) => isAllianceBoard(b.key)).flatMap((b) => b.rows.map((r) => [r.id, r] as const)));
  if (allies.size) await pool.query(
    `INSERT INTO roster.alliance_names (aid, abbr, name) SELECT * FROM unnest($1::bigint[], $2::text[], $3::text[]) ON CONFLICT (aid) DO NOTHING`,
    [[...allies.keys()], [...allies.values()].map((a) => a.abbr), [...allies.values()].map((a) => a.name)]);
  return known.length;
}

/** One line per board for any kingdom: its best score, the combined top 10 and the combined top 100. */
export async function storeTops(q: pg.Pool | pg.PoolClient, kid: number, day: string, boards: Boards): Promise<void> {
  const rows = [...boards].map(([key, raw]) => ({ key, scores: clean(key, raw).map((r) => r.score ?? 0) })).filter((r) => r.scores.length);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  if (rows.length) await q.query(
    `INSERT INTO roster.kingdom_tops (kid, day, board, n, top1, top10, total)
     SELECT $1, $2, * FROM unnest($3::text[], $4::int[], $5::bigint[], $6::bigint[], $7::bigint[])
     ON CONFLICT (kid, day, board) DO UPDATE SET n = excluded.n, top1 = excluded.top1, top10 = excluded.top10, total = excluded.total`,
    [kid, day, rows.map((r) => r.key), rows.map((r) => r.scores.length), rows.map((r) => r.scores[0]),
      rows.map((r) => sum(r.scores.slice(0, 10))), rows.map((r) => sum(r.scores))]);
}
