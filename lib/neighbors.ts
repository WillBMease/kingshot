// Neighbouring kingdoms (likely KvK opponents) from scripts/neighbors.ts, and the alliances of a KvK
// opponent we hold full rosters for (scripts/kvk.ts).
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { db } from "./db.ts";
import { KID } from "./config.ts";

export type Neighbor = {
  kid: number; ours: boolean;
  openedOn: string | null; ageDays: number | null;
  power: number | null; gain7: number | null; active7: number | null; players: number | null;
  top10: number | null;          // combined power of the kingdom's top 10 players
  topPlayer: { name: string | null; power: number | null } | null;
  topAlliance: { abbr: string | null; name: string | null; power: number | null } | null;
  kvk: { season: number; opponent: number | null } | null; // this season's pair, if it's in KvK
  day: string;
};

const num = (v: unknown) => (v == null ? null : Number(v));

/** Latest stored day of every kingdom in range, by number. */
export async function getNeighbors(): Promise<Neighbor[]> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const pool = await db();
  const { rows } = await pool.query<{
    kid: number; day: string; opened_on: string | null; power: string | null; power_gain_7d: string | null;
    active_7d: number | null; player_count: number | null;
  }>(
    `SELECT DISTINCT ON (kid) kid, day::text AS day, opened_on::text AS opened_on, power, power_gain_7d, active_7d, player_count
     FROM roster.kingdom_days WHERE day > now() - interval '7 days' ORDER BY kid, day DESC`);
  if (!rows.length) return [];
  const [boards, pairs] = await Promise.all([
    pool.query<{ kid: number; board: string; rank: number; abbr: string | null; name: string | null; score: string | null }>(
      `SELECT b.kid, b.board, b.rank, b.abbr, b.name, b.score FROM roster.kingdom_board_rows b
       JOIN unnest($1::int[], $2::date[]) AS l(kid, day) ON l.kid = b.kid AND l.day = b.day
       WHERE (b.board = 'personal_power' AND b.rank <= 10) OR (b.board = 'alliance_power' AND b.rank = 1)`,
      [rows.map((r) => r.kid), rows.map((r) => r.day)]),
    pool.query<{ season: number; kid: number; opponent: number | null }>(
      `SELECT season, kid, opponent FROM roster.kvk_pairs
       WHERE season = (SELECT max(season) FROM roster.kvk_pairs) AND kid = ANY($1::int[])`, [rows.map((r) => r.kid)]),
  ]);
  const now = Date.now();
  return rows.map((r) => {
    const mine = boards.rows.filter((b) => b.kid === r.kid);
    const players = mine.filter((b) => b.board === "personal_power").sort((a, b) => a.rank - b.rank);
    const ally = mine.find((b) => b.board === "alliance_power");
    const pair = pairs.rows.find((p) => p.kid === r.kid);
    return {
      kid: r.kid, ours: r.kid === KID, day: r.day,
      openedOn: r.opened_on,
      ageDays: r.opened_on ? Math.floor((now - Date.parse(`${r.opened_on}T00:00:00Z`)) / 86_400_000) : null,
      power: num(r.power), gain7: num(r.power_gain_7d), active7: r.active_7d, players: r.player_count,
      top10: players.length ? players.reduce((a, p) => a + (num(p.score) ?? 0), 0) : null,
      topPlayer: players[0] ? { name: players[0].name, power: num(players[0].score) } : null,
      topAlliance: ally ? { abbr: ally.abbr, name: ally.name, power: num(ally.score) } : null,
      kvk: pair ? { season: pair.season, opponent: pair.opponent } : null,
    };
  });
}

export type OpponentAlliance = {
  aid: number; abbr: string | null; name: string | null; power: number | null; rank: number | null;
  members: number | null; profiled: number; takenAt: string;
};

/** The opponent kingdom's alliances we hold full rosters for, strongest first. */
export async function getOpponentAlliances(kid: number): Promise<OpponentAlliance[]> {
  const { rows } = await (await db()).query<{
    aid: string; abbr: string | null; name: string | null; power: string | null; power_rank: number | null;
    member_count: number | null; taken_at: string; profiled: number;
  }>(
    `SELECT l.*, (SELECT count(*)::int FROM roster.watch_profiles p WHERE p.snapshot_id = l.id) AS profiled
     FROM (SELECT DISTINCT ON (aid) * FROM roster.watch_snapshots WHERE kid = $1 AND kind = 'full'
           AND taken_at > now() - interval '7 days' ORDER BY aid, taken_at DESC) l
     ORDER BY l.power DESC NULLS LAST`, [kid]);
  return rows.map((r) => ({
    aid: Number(r.aid), abbr: r.abbr, name: r.name, power: num(r.power), rank: r.power_rank,
    members: r.member_count, profiled: r.profiled, takenAt: r.taken_at,
  }));
}

export type KingdomBoardAlliance = {
  rank: number; aid: number | null; abbr: string | null; name: string | null; power: number | null;
  members: number | null; hasRoster: boolean;
};
export type KingdomBoardPlayer = {
  rank: number; uid: number | null; name: string | null; power: number | null; avatar: string | null;
  abbr: string | null; aid: number | null; known: boolean; // known: we hold a roster with them, so /member works
};
export type KingdomDetail = {
  me: Neighbor; us: Neighbor | null;
  series: [string, number | null][];   // power by day
  usSeries: [string, number | null][]; // ours on the same days
  alliances: KingdomBoardAlliance[]; players: KingdomBoardPlayer[];
  rank: { power: number; top10: number; of: number }; // among the neighbours
};

/** One neighbouring kingdom: its latest stats, power history and top-100 boards, with links where we hold rosters. */
export async function getKingdomDetail(kid: number): Promise<KingdomDetail | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  if (!Number.isSafeInteger(kid)) return null;
  const all = await getNeighbors();
  const me = all.find((n) => n.kid === kid);
  if (!me) return null;
  const pool = await db();
  const [hist, board, rosters] = await Promise.all([
    pool.query<{ kid: number; day: string; power: string | null }>(
      "SELECT kid, day::text AS day, power FROM roster.kingdom_days WHERE kid = ANY($1::int[]) ORDER BY day", [[kid, KID]]),
    pool.query<{ board: string; rank: number; entity: string | null; abbr: string | null; name: string | null; score: string | null }>(
      "SELECT board, rank, entity, abbr, name, score FROM roster.kingdom_board_rows WHERE kid = $1 AND day = $2 ORDER BY board, rank",
      [kid, me.day]),
    // The newest roster of each of this kingdom's alliances we hold (last 3 days), with its members.
    pool.query<{ aid: string; abbr: string | null; member_count: number | null; uid: string; avatar_url: string | null }>(
      `WITH latest AS (SELECT DISTINCT ON (aid) id, aid, abbr, member_count FROM roster.watch_snapshots
                       WHERE taken_at > now() - interval '3 days' AND kid = $1 ORDER BY aid, taken_at DESC)
       SELECT l.aid, l.abbr, l.member_count, m.uid, av.avatar_url
       FROM latest l JOIN roster.watch_members m ON m.snapshot_id = l.id LEFT JOIN roster.avatars av ON av.uid = m.uid`,
      [kid === KID ? -1 : kid]),
  ]);
  const byAid = new Map<number, { abbr: string | null; count: number | null }>();
  const byUid = new Map<number, { aid: number; abbr: string | null; avatar: string | null }>();
  for (const r of rosters.rows) {
    byAid.set(Number(r.aid), { abbr: r.abbr, count: r.member_count });
    byUid.set(Number(r.uid), { aid: Number(r.aid), abbr: r.abbr, avatar: r.avatar_url });
  }
  const alliances = board.rows.filter((b) => b.board === "alliance_power").map((b) => {
    const aid = num(b.entity), held = aid != null ? byAid.get(aid) : undefined;
    return { rank: b.rank, aid, abbr: b.abbr, name: b.name, power: num(b.score), members: held?.count ?? null, hasRoster: !!held };
  });
  const players = board.rows.filter((b) => b.board === "personal_power").map((b) => {
    const uid = num(b.entity), m = uid != null ? byUid.get(uid) : undefined;
    return { rank: b.rank, uid, name: b.name, power: num(b.score), avatar: m?.avatar ?? null, abbr: m?.abbr ?? null, aid: m?.aid ?? null, known: !!m };
  });
  const rankOf = (f: (n: Neighbor) => number | null) =>
    1 + all.filter((n) => (f(n) ?? -1) > (f(me) ?? -1)).length;
  return {
    me, us: all.find((n) => n.ours) ?? null,
    series: hist.rows.filter((h) => h.kid === kid).map((h) => [h.day, num(h.power)]),
    usSeries: hist.rows.filter((h) => h.kid === kid).map((h) =>
      [h.day, num(hist.rows.find((u) => u.kid === KID && u.day === h.day)?.power)]),
    alliances, players,
    rank: { power: rankOf((n) => n.power), top10: rankOf((n) => n.top10), of: all.length },
  };
}

export type PairingStats = { season: number; n: number; median: number; p90: number; max: number };

/**
 * How far apart (in kingdom numbers) the newest kingdoms in the current KvK season were paired: the
 * 200 highest-numbered kingdoms in it. KvK takes kingdoms in age batches and pairs them within small
 * blocks of consecutive numbers, so this says how close our opponent's number will likely be.
 */
export async function getPairingStats(): Promise<PairingStats | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const { rows: [r] } = await (await db()).query<{ season: number | null; n: number; median: number | null; p90: number | null; max: number | null }>(
    `WITH cur AS (SELECT * FROM roster.kvk_pairs WHERE season = (SELECT max(season) FROM roster.kvk_pairs) AND opponent IS NOT NULL),
          recent AS (SELECT * FROM cur WHERE kid > (SELECT max(kid) FROM cur) - 200)
     SELECT max(season) AS season, count(*)::int AS n,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY abs(kid - opponent)) AS median,
       percentile_cont(0.9) WITHIN GROUP (ORDER BY abs(kid - opponent)) AS p90,
       max(abs(kid - opponent)) AS max FROM recent`);
  if (!r?.season || !r.n) return null;
  return { season: r.season, n: r.n, median: Math.round(r.median ?? 0), p90: Math.round(r.p90 ?? 0), max: Number(r.max) };
}
