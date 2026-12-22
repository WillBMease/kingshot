// Views of our kingdom's leaderboard history (roster.leaderboards, collected by lib/boardStore.ts).
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { ALLIANCES } from "./config.ts";
import { db } from "./db.ts";
import { avatarsOf } from "./avatars.ts";
import { BOARDS, boardOf, isAllianceBoard, type BoardKey } from "./boards.ts";

const DAY = 86_400_000;
type Raw = { board: string; day: string; taken_at: string; ranks: number[]; entities: (string | number)[]; scores: (string | number)[] };
type Entry = { rank: number; score: number };
type Day = { board: string; day: string; at: string; by: Map<number, Entry> };

const parse = (r: Raw): Day => ({
  board: r.board, day: r.day, at: r.taken_at,
  by: new Map(r.entities.map((e, i) => [Number(e), { rank: r.ranks[i], score: Number(r.scores[i]) }])),
});
/** The day closest to `days` before the last one, within reason (null when history is too short). */
function before(days: Day[], n: number): Day | null {
  const last = Date.parse(days.at(-1)!.day);
  const fits = days.filter((d) => { const gap = (last - Date.parse(d.day)) / DAY; return gap >= n * 0.5 && gap <= n * 1.5; });
  return fits.sort((a, b) => Math.abs((last - Date.parse(a.day)) / DAY - n) - Math.abs((last - Date.parse(b.day)) / DAY - n))[0] ?? null;
}
/** Rebuilt days miss a few places, so "wasn't on it" is only certain when that place list is complete. */
const complete = (d: Day | null) => !!d && d.by.size >= 98;

export type LeaderRow = {
  id: number; rank: number; score: number; name: string | null; avatar: string | null;
  abbr: string | null; aid: number | null; tag: string | null; // tag: one of our alliances
  was: number | null; gain7: number | null; isNew: boolean; points: [string, number | null][];
};
export type Leaderboard = {
  board: BoardKey; day: string; at: string; since: string; days: number; base: string | null;
  rows: LeaderRow[]; dropped: { id: number; name: string | null; was: number }[];
};

export async function getLeaderboard(board: string): Promise<Leaderboard | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const def = boardOf(board);
  if (!def) return null;
  const pool = await db();
  const { rows } = await pool.query<Raw>(
    `SELECT board, day::text AS day, taken_at, ranks, entities, scores FROM roster.leaderboards
     WHERE board = $1 AND day > (SELECT max(day) FROM roster.leaderboards WHERE board = $1) - 30 ORDER BY day`, [board]);
  if (!rows.length) return null;
  const days = rows.map(parse), last = days.at(-1)!, base = before(days, 7);
  const gone = complete(last) && base ? [...base.by].filter(([id]) => !last.by.has(id)) : [];
  const ids = [...last.by.keys(), ...gone.map(([id]) => id)];
  const alliance = isAllianceBoard(board);
  const [names, avatars] = await Promise.all([
    pool.query<{ id: number; name: string | null; abbr: string | null; aid: number | null }>(alliance
      ? "SELECT aid AS id, name, abbr, aid FROM roster.alliance_names WHERE aid = ANY($1::bigint[])"
      : `SELECT p.uid AS id, p.nick_name AS name, a.abbr, d.aid FROM roster.players p
         LEFT JOIN LATERAL (SELECT aid FROM roster.player_days WHERE uid = p.uid ORDER BY day DESC LIMIT 1) d ON true
         LEFT JOIN roster.alliance_names a ON a.aid = d.aid WHERE p.uid = ANY($1::bigint[])`, [ids]),
    alliance ? new Map<number, string>() : avatarsOf(ids),
  ]);
  const who = new Map(names.rows.map((n) => [Number(n.id), n]));
  return {
    board: def.key, day: last.day, at: last.at, since: days[0].day, days: days.length, base: base?.day ?? null,
    rows: [...last.by].map(([id, e]) => {
      const n = who.get(id), was = base?.by.get(id), aid = n?.aid != null ? Number(n.aid) : null;
      return {
        id, rank: e.rank, score: e.score, name: n?.name ?? null, avatar: avatars.get(id) ?? null, abbr: n?.abbr ?? null, aid,
        tag: ALLIANCES.find((a) => a.aid === aid)?.tag ?? null,
        was: was?.rank ?? null, gain7: was ? e.score - was.score : null, isNew: !was && complete(base),
        points: days.map((d) => [d.day, d.by.get(id)?.score ?? null] as [string, number | null]),
      };
    }).sort((a, b) => a.rank - b.rank || b.score - a.score),
    dropped: gone.map(([id, e]) => ({ id, name: who.get(id)?.name ?? null, was: e.rank })).sort((a, b) => a.was - b.was),
  };
}

export type BoardSummary = {
  board: BoardKey; day: string; leader: { id: number; name: string | null; score: number } | null;
  ours: { tag: string; n: number; best: number | null }[]; // places our alliances hold in the top 100
  cutoff: number | null; cutoffWas: number | null;         // score of #100, now and a week ago
};

/** Every board in one line: who leads, how many places we hold, and what it takes to be on it. */
export async function getBoardSummaries(): Promise<BoardSummary[]> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const pool = await db();
  const { rows } = await pool.query<Raw>(
    `SELECT board, day::text AS day, taken_at, ranks, entities, scores FROM roster.leaderboards
     WHERE day > (SELECT max(day) FROM roster.leaderboards) - 12 ORDER BY board, day`);
  const byBoard = Map.groupBy(rows.map(parse), (d) => d.board);
  const lasts = [...byBoard.values()].map((d) => d.at(-1)!);
  const uids = [...new Set(lasts.filter((d) => !isAllianceBoard(d.board)).flatMap((d) => [...d.by.keys()]))];
  const { rows: info } = await pool.query<{ uid: number; name: string | null; aid: number | null }>(
    `SELECT p.uid, p.nick_name AS name, d.aid FROM roster.players p
     LEFT JOIN LATERAL (SELECT aid FROM roster.player_days WHERE uid = p.uid ORDER BY day DESC LIMIT 1) d ON true
     WHERE p.uid = ANY($1::bigint[])`, [uids]);
  const { rows: allies } = await pool.query<{ aid: number; name: string | null; abbr: string | null }>("SELECT aid, name, abbr FROM roster.alliance_names WHERE aid = ANY($1::bigint[])",
    [lasts.filter((d) => isAllianceBoard(d.board)).flatMap((d) => [...d.by.keys()])]);
  const who = new Map(info.map((i) => [Number(i.uid), i])), ally = new Map(allies.map((a) => [Number(a.aid), a]));
  const cut = (d: Day | null) => (d ? [...d.by.values()].sort((a, b) => b.rank - a.rank).find((e) => e.rank >= 98)?.score ?? null : null);
  return BOARDS.flatMap((b): BoardSummary[] => {
    const days = byBoard.get(b.key);
    if (!days) return [];
    const last = days.at(-1)!, all = isAllianceBoard(b.key);
    const lead = [...last.by].sort((x, y) => x[1].rank - y[1].rank)[0];
    const aidOf = (id: number) => (all ? id : Number(who.get(id)?.aid ?? 0));
    return [{
      board: b.key, day: last.day,
      leader: lead ? { id: lead[0], name: (all ? (ally.get(lead[0]) ? `[${ally.get(lead[0])!.abbr}] ${ally.get(lead[0])!.name}` : null) : who.get(lead[0])?.name) ?? null, score: lead[1].score } : null,
      ours: ALLIANCES.map((a) => {
        const mine = [...last.by].filter(([id]) => aidOf(id) === a.aid).map(([, e]) => e.rank);
        return { tag: a.tag, n: mine.length, best: mine.length ? Math.min(...mine) : null };
      }),
      cutoff: cut(last), cutoffWas: cut(before(days, 7)),
    }];
  });
}

export type MemberBoard = {
  board: BoardKey; rank: number | null; score: number | null; was: number | null; gain7: number | null;
  best: number; bestDay: string; points: [string, number | null][];
};

/** One player's places on the kingdom boards over time, best current place first. */
export async function getMemberBoards(uid: number): Promise<MemberBoard[]> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const { rows } = await (await db()).query<{ board: string; day: string; rank: number | null; score: number | null }>(
    `SELECT l.board, l.day::text AS day, l.ranks[p.i] AS rank, l.scores[p.i] AS score
     FROM roster.leaderboards l CROSS JOIN LATERAL (SELECT array_position(l.entities, $1::bigint) AS i) p
     WHERE l.board NOT LIKE 'alliance%' AND l.day > current_date - 60 ORDER BY l.board, l.day`, [uid]);
  return [...Map.groupBy(rows, (r) => r.board)].flatMap(([board, days]): MemberBoard[] => {
    const on = days.filter((d) => d.rank != null), def = boardOf(board);
    if (!on.length || !def) return [];
    const last = days.at(-1)!, lastT = Date.parse(last.day);
    const base = days.filter((d) => { const g = (lastT - Date.parse(d.day)) / DAY; return d.rank != null && g >= 4 && g <= 10; })
      .sort((a, b) => Math.abs(lastT - Date.parse(a.day) - 7 * DAY) - Math.abs(lastT - Date.parse(b.day) - 7 * DAY))[0];
    const best = on.reduce((a, b) => (b.rank! < a.rank! ? b : a));
    return [{
      board: def.key, rank: last.rank, score: last.score != null ? Number(last.score) : null, was: base?.rank ?? null,
      gain7: base && last.score != null ? Number(last.score) - Number(base.score) : null, best: best.rank!, bestDay: best.day,
      points: days.map((d) => [d.day, d.score == null ? null : Number(d.score)]),
    }];
  }).sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
}
