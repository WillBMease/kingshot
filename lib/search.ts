// Find players by current or past name, governor id or player id, across every roster we keep:
// IXO/FLO, the other top alliances, the lookups of members who left and the position pass's daily
// lookups of everyone else we've found in the kingdom.
import { db } from "./db.ts";
import { KID, NO_ALLIANCE, tagOfAid } from "./config.ts";
import { avatarSrc } from "./format.ts";

export type SearchHit = {
  uid: number; gid: number | null; name: string; avatar: string | null; power: number | null;
  where: string; whereAid: number | null; tracked: boolean; // latest alliance seen
  kingdom: number | null; // set when that was in another kingdom (a neighbour or KvK opponent)
  seen: string; // latest sighting
  matchedName: string | null; // the old name that matched, if not their current one
};

type Row = { uid: number; nick_name: string | null; governor_id: number | null; power: number | null; avatar_url: string | null; taken_at: string; aid: number | null; abbr: string | null; kid: number | null };

export async function searchPlayers(raw: string, limit = 40): Promise<SearchHit[]> {
  const q = raw.trim();
  if (q.length < 2) return [];
  const pool = await db();
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const num = /^\d+$/.test(q) ? q : null;
  const sightings = `
    SELECT m.uid, m.nick_name, m.governor_id, m.power, m.avatar_url, s.taken_at, s.aid, s.abbr, s.kid
      FROM roster.member_snapshots m JOIN roster.snapshots s ON s.id = m.snapshot_id
    UNION ALL
    SELECT m.uid, m.nick_name, m.governor_id, m.power, m.avatar_url, s.taken_at, s.aid, s.abbr, s.kid
      FROM roster.watch_members m JOIN roster.watch_snapshots s ON s.id = m.snapshot_id
    UNION ALL
    SELECT uid, nick_name, governor_id, power, avatar_url, taken_at, aid, alliance_abbr, kid FROM roster.outside_snapshots
    UNION ALL
    SELECT d.uid, p.nick_name, p.governor_id, d.power, NULL, d.seen_at, d.aid, a.abbr, d.kid
      FROM roster.player_days d LEFT JOIN roster.players p USING (uid) LEFT JOIN roster.alliance_names a ON a.aid = d.aid`;
  // Names to match: every sighting's, plus each name the position pass has seen (roster.player_names).
  const names = `
    SELECT uid, nick_name, governor_id FROM (${sightings}) s
    UNION ALL SELECT uid, name, NULL FROM roster.player_names`;
  // Players with any matching name or id, then everyone's latest sighting.
  const { rows: matches } = await pool.query<{ uid: number; names: string[] }>(
    `SELECT uid, array_agg(DISTINCT nick_name) AS names FROM (${names}) x
     WHERE nick_name ILIKE $1 OR ($2::text IS NOT NULL AND (governor_id::text = $2 OR uid::text = $2))
     GROUP BY uid LIMIT $3`, [like, num, limit]);
  if (!matches.length) return [];
  const { rows: latest } = await pool.query<Row>(
    `SELECT DISTINCT ON (x.uid) x.uid, x.nick_name, x.governor_id, x.power, COALESCE(av.avatar_url, x.avatar_url) AS avatar_url,
            x.taken_at, x.aid, x.abbr, x.kid
     FROM (${sightings}) x LEFT JOIN roster.avatars av ON av.uid = x.uid
     WHERE x.uid = ANY($1::bigint[]) ORDER BY x.uid, x.taken_at DESC`,
    [matches.map((m) => m.uid)]);
  const lower = q.toLowerCase();
  return latest.map((r): SearchHit => {
    const tag = tagOfAid(r.aid);
    const names = matches.find((m) => m.uid === r.uid)?.names ?? [];
    const current = r.nick_name ?? String(r.uid);
    const old = current.toLowerCase().includes(lower) ? null : names.find((n) => n?.toLowerCase().includes(lower)) ?? null;
    return {
      uid: r.uid, gid: r.governor_id, name: current, avatar: avatarSrc(r.avatar_url), power: r.power,
      where: tag ?? r.abbr ?? (r.aid ? String(r.aid) : NO_ALLIANCE), whereAid: r.aid, tracked: !!tag,
      kingdom: r.kid != null && r.kid !== KID ? r.kid : null,
      seen: r.taken_at, matchedName: old,
    };
  }).sort((a, b) => Number(b.tracked) - Number(a.tracked) || (b.power ?? 0) - (a.power ?? 0));
}
