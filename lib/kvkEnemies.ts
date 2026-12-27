// Before we have a KvK opponent: the strongest players of the kingdoms we'll most likely be paired with.
// Once there is one, lib/kvkMatchup.ts ranks its actual players.
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { HOME, KID } from "./config.ts";
import { db } from "./db.ts";
import { avatarSrc } from "./format.ts";
import { getNeighbors, getPairingStats } from "./neighbors.ts";
import { getReadiness } from "./readiness.ts";

export type LikelyEnemy = { uid: number | null; name: string; avatar: string | null; kid: number; abbr: string | null; power: number; kills: number | null; known: boolean };
export type LikelyKingdom = { kid: number; best: number; aboveBest: number; aboveFifth: number };
export type LikelyEnemies = { players: LikelyEnemy[]; kingdoms: LikelyKingdom[]; best: number; fifth: number; within: number };

/** Strongest players of the kingdoms KvK most likely pairs us with, and how many top our own best. */
export async function getLikelyEnemies(n = 25): Promise<LikelyEnemies | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const [near, stats, home] = await Promise.all([getNeighbors(), getPairingStats(), getReadiness(HOME.tag)]);
  const powers = (home?.rows ?? []).map((r) => r.power ?? 0).sort((a, b) => b - a);
  const likely = stats ? near.filter((k) => !k.ours && !k.kvk && Math.abs(k.kid - KID) <= stats.median) : [];
  if (!likely.length || powers.length < 5) return null;
  const [best, , , , fifth] = powers;
  const pool = await db();
  const { rows } = await pool.query<{ kid: number; uid: string | null; name: string | null; power: string }>(
    `SELECT b.kid, b.entity AS uid, b.name, b.score AS power FROM roster.kingdom_board_rows b
     JOIN unnest($1::int[], $2::date[]) AS l(kid, day) ON l.kid = b.kid AND l.day = b.day
     WHERE b.board = 'personal_power' AND b.score IS NOT NULL ORDER BY b.score DESC`, [likely.map((k) => k.kid), likely.map((k) => k.day)]);
  const top = rows.slice(0, n);
  const { rows: seen } = await pool.query<{ uid: string; kills: string | null; abbr: string | null; avatar_url: string | null }>(
    `SELECT DISTINCT ON (m.uid) m.uid, m.kills, s.abbr, COALESCE(av.avatar_url, m.avatar_url) AS avatar_url
     FROM roster.watch_members m JOIN roster.watch_snapshots s ON s.id = m.snapshot_id LEFT JOIN roster.avatars av ON av.uid = m.uid
     WHERE m.uid = ANY($1::bigint[]) AND s.taken_at > now() - interval '3 days' ORDER BY m.uid, s.taken_at DESC`,
    [top.map((r) => r.uid).filter((u) => u != null)]);
  const info = new Map(seen.map((s) => [Number(s.uid), s]));
  return {
    best, fifth, within: stats!.median,
    players: top.map((r) => {
      const uid = r.uid == null ? null : Number(r.uid), s = uid != null ? info.get(uid) : undefined;
      return { uid, name: r.name ?? String(uid ?? "?"), avatar: avatarSrc(s?.avatar_url), kid: r.kid, abbr: s?.abbr ?? null,
        power: Number(r.power), kills: s?.kills != null ? Number(s.kills) : null, known: !!s };
    }),
    kingdoms: likely.map((k) => {
      const p = rows.filter((r) => r.kid === k.kid).map((r) => Number(r.power));
      return { kid: k.kid, best: p[0] ?? 0, aboveBest: p.filter((x) => x > best).length, aboveFifth: p.filter((x) => x > fifth).length };
    }).sort((a, b) => b.aboveFifth - a.aboveFifth || b.best - a.best),
  };
}
