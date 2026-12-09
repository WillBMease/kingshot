// Neighbouring kingdoms (likely KvK opponents) from scripts/neighbors.ts, and the alliances of a KvK
// opponent we hold full rosters for (scripts/kvk.ts).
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
