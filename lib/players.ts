// The players directory: every player the position pass tracks (lib/positions.ts), with their latest
// reading and power change over the last 7 days, filtered and sorted for scouting recruits. History
// rows are only written when something changed, so "latest" is the newest row of anyone looked up in
// the last 2 weeks, and a player whose newest row is older simply hasn't changed since.
import { db } from "./db.ts";
import { TRACKED_AIDS } from "./config.ts";
import { avatarSrc } from "./format.ts";

export const SCOPES = ["outside", "free", "all"] as const;
export const SORTS = ["power", "growth", "tc"] as const;
export const PAGE = 100;
export type Scope = (typeof SCOPES)[number];
export type Sort = (typeof SORTS)[number];
export type PlayerFilter = { scope: Scope; sort: Sort; tc: number | null; offMap: boolean; page: number };

export type DirectoryPlayer = {
  uid: number; gid: number | null; name: string; avatar: string | null;
  aid: number | null; abbr: string | null; power: number | null; tc: number | null; kills: number | null;
  x: number | null; y: number | null; seenAt: string;
  gain: number | null; gainDays: number; // power change since the earliest reading in the last 7 days
};
export type Directory = {
  players: DirectoryPlayer[]; total: number;
  counts: { tracked: number; onMap: number; free: number; ours: number };
};

type Row = {
  uid: number; governor_id: number | null; nick_name: string | null; avatar_url: string | null; aid: number | null; abbr: string | null;
  power: number | null; town_center_level: number | null; kills: number | null; x: number | null; y: number | null; seen_at: string;
  gain: number | null; gain_days: number | null; total: number;
};

const ORDER: Record<Sort, string> = {
  power: "l.power DESC NULLS LAST",
  growth: "gain DESC NULLS LAST, l.power DESC NULLS LAST",
  tc: "l.town_center_level DESC NULLS LAST, l.power DESC NULLS LAST",
};

export async function getDirectory(f: PlayerFilter): Promise<Directory> {
  const pool = await db();
  const ours = [...TRACKED_AIDS];
  // Latest reading, and the reading as of 7 days ago (the newest row on or before then; for players
  // first seen since, their earliest row) for the change.
  const recent = `
    latest AS (SELECT DISTINCT ON (d.uid) d.uid, d.day, d.seen_at, d.aid, d.power, d.town_center_level, d.kills, d.x, d.y,
                      p.nick_name, p.governor_id, a.abbr, av.avatar_url
               FROM roster.player_days d JOIN roster.players p ON p.uid = d.uid AND p.last_checked >= now() - interval '14 days'
               LEFT JOIN roster.alliance_names a ON a.aid = d.aid LEFT JOIN roster.avatars av ON av.uid = d.uid
               ORDER BY d.uid, d.day DESC),
    base AS (SELECT DISTINCT ON (uid) uid, power AS p0, day AS d0 FROM roster.player_days
             WHERE day <= current_date - 7 AND power IS NOT NULL ORDER BY uid, day DESC),
    early AS (SELECT DISTINCT ON (uid) uid, power AS p0, day AS d0 FROM roster.player_days
             WHERE day > current_date - 7 AND power IS NOT NULL ORDER BY uid, day)`;
  const [{ rows }, { rows: [c] }] = await Promise.all([
    pool.query<Row>(
      `WITH ${recent}
       SELECT l.uid, l.governor_id, l.nick_name, l.avatar_url, l.aid, l.abbr, l.power, l.town_center_level, l.kills, l.x, l.y, l.seen_at,
              CASE WHEN b.d0 IS NOT NULL THEN l.power - b.p0 WHEN e.d0 < l.day THEN l.power - e.p0 END AS gain,
              LEAST(7, current_date - COALESCE(b.d0, e.d0)) AS gain_days, count(*) OVER () AS total
       FROM latest l LEFT JOIN base b USING (uid) LEFT JOIN early e USING (uid)
       WHERE ($1 = 'all' OR ($1 = 'outside' AND (l.aid IS NULL OR NOT l.aid = ANY($2::bigint[]))) OR ($1 = 'free' AND l.aid IS NULL))
         AND ($3::int IS NULL OR l.town_center_level >= $3)
         AND ($4 OR l.x IS NOT NULL)
       ORDER BY ${ORDER[f.sort]}, l.uid
       LIMIT ${PAGE} OFFSET $5`,
      [f.scope, ours, f.tc, f.offMap, f.page * PAGE]),
    pool.query<{ tracked: number; on_map: number; free: number; ours: number }>(
      `WITH ${recent}
       SELECT count(*) AS tracked, count(*) FILTER (WHERE x IS NOT NULL) AS on_map,
              count(*) FILTER (WHERE aid IS NULL AND x IS NOT NULL) AS free,
              count(*) FILTER (WHERE aid = ANY($1::bigint[])) AS ours
       FROM latest`, [ours]),
  ]);
  return {
    total: Number(rows[0]?.total ?? 0),
    counts: { tracked: Number(c?.tracked ?? 0), onMap: Number(c?.on_map ?? 0), free: Number(c?.free ?? 0), ours: Number(c?.ours ?? 0) },
    players: rows.map((r) => ({
      uid: r.uid, gid: r.governor_id, name: r.nick_name ?? String(r.uid), avatar: avatarSrc(r.avatar_url),
      aid: r.aid, abbr: r.abbr, power: r.power, tc: r.town_center_level, kills: r.kills, x: r.x, y: r.y, seenAt: r.seen_at,
      gain: r.gain, gainDays: Number(r.gain_days ?? 0),
    })),
  };
}
