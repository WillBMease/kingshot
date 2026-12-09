// Everything we can place on the kingdom map: the city of everyone in the top-100 alliances (from the
// 6-hourly position lookups, with shield and burn timers), and the kingdom's outposts. Until a
// position pass has run, IXO and FLO members fall back to their daily full profiles.
import { db } from "./db.ts";
import { ALLIANCES, HOME_WATCH, tagOfAid } from "./config.ts";
import { avatarSrc } from "./format.ts";

export const MAP_SIZE = 1200;

export type MapCity = {
  uid: number; name: string; power: number | null; tc: number | null;
  aid: number | null; tag: string | null; // tag: the tracked alliance's tag, if any
  x: number; y: number; shieldUntil: string | null; burnUntil: string | null; seenAt: string;
  avatar?: string | null; rank?: number | null; // tracked members only (keeps the payload small)
};
export type MapAlliance = { aid: number; abbr: string; name: string | null; tag: string | null; power: number | null; rank: number | null };
export type MapOutpost = {
  id: number; name: string; level: number | null; x: number; y: number; buff: string | null;
  state: string | null; ownerAid: number | null; ownerAbbr: string | null; ownerName: string | null;
  endTime: string | null; fetchedAt: string;
};
export type KingdomMap = { cities: MapCity[]; alliances: MapAlliance[]; outposts: MapOutpost[]; positionsAt: string | null; now: number /* server clock when read */ };

const iso = (v: string | Date | null) => (v == null ? null : new Date(v).toISOString());
const num = (v: string | number | null) => (v == null ? null : Number(v));

export async function getMap(): Promise<KingdomMap> {
  const pool = await db();
  const tags = ALLIANCES.map((a) => a.tag);
  const [{ rows: all }, { rows: ours }, { rows: board }, { rows: outposts }] = await Promise.all([
    pool.query<{ uid: string; nick_name: string | null; power: string | null; town_center_level: number | null; aid: string | null; abbr: string | null;
      x: number; y: number; shield_until: Date | null; burn_until: Date | null; seen_at: Date }>(
      // only positions from the last 3 days, so players who quit or changed kingdom drop off
      `SELECT uid, nick_name, power, town_center_level, aid, abbr, x, y, shield_until, burn_until, seen_at
       FROM roster.cities WHERE x IS NOT NULL AND seen_at > now() - interval '3 days'`),
    // Tracked members: names, power and rank from the newest roster; position from cities or the daily profile.
    pool.query<{ uid: string; nick_name: string | null; avatar_url: string | null; power: string | null; town_center_level: number | null;
      alliance_rank: number | null; tag: string; aid: string | null; x: number | null; y: number | null; shield_until: Date | null; burn_until: Date | null; taken_at: Date | null }>(
      `WITH newest AS (SELECT DISTINCT ON (tag) id, tag, aid FROM roster.snapshots WHERE tag = ANY($1::text[]) ORDER BY tag, taken_at DESC),
            prof AS (SELECT DISTINCT ON (p.uid) p.uid, p.x, p.y, p.shield_until, p.burn_until, s.taken_at
                     FROM roster.member_profiles p JOIN roster.snapshots s ON s.id = p.snapshot_id
                     WHERE s.tag = ANY($1::text[]) AND p.x IS NOT NULL ORDER BY p.uid, s.taken_at DESC)
       SELECT m.uid, m.nick_name, COALESCE(av.avatar_url, m.avatar_url) AS avatar_url, m.power, m.town_center_level, m.alliance_rank,
              n.tag, n.aid, p.x, p.y, p.shield_until, p.burn_until, p.taken_at
       FROM newest n JOIN roster.member_snapshots m ON m.snapshot_id = n.id LEFT JOIN prof p ON p.uid = m.uid
       LEFT JOIN roster.avatars av ON av.uid = m.uid`, [tags]),
    pool.query<{ aid: string; abbr: string | null; name: string | null; power: string | null; power_rank: number | null }>(
      `SELECT DISTINCT ON (aid) aid, abbr, name, power, power_rank FROM roster.watch_snapshots
       WHERE taken_at > now() - interval '3 days' AND ${HOME_WATCH} ORDER BY aid, taken_at DESC`),
    pool.query<{ outpost_id: number; name: string | null; level: number | null; x: number; y: number; buff_name: string | null; buff_pct: number | null;
      state: string | null; owner_aid: string | null; owner_abbr: string | null; owner_name: string | null; end_time: Date | null; fetched_at: Date }>(
      "SELECT * FROM roster.outposts WHERE x IS NOT NULL ORDER BY outpost_id"),
  ]);

  const cities = new Map<number, MapCity>();
  for (const c of all) {
    const uid = Number(c.uid), aid = num(c.aid);
    cities.set(uid, {
      uid, name: c.nick_name ?? String(uid), power: num(c.power), tc: c.town_center_level, aid, tag: null,
      x: c.x, y: c.y, shieldUntil: iso(c.shield_until), burnUntil: iso(c.burn_until), seenAt: iso(c.seen_at)!,
    });
  }
  // Tracked members: the newest roster decides who's in and their name; the position comes from the
  // lookups, or else the daily profile.
  for (const m of ours) {
    const uid = Number(m.uid), c = cities.get(uid);
    const pos = c ?? (m.x != null && m.y != null && m.taken_at ? {
      x: m.x, y: m.y, shieldUntil: iso(m.shield_until), burnUntil: iso(m.burn_until), seenAt: iso(m.taken_at)!,
    } : null);
    if (!pos) continue;
    cities.set(uid, {
      uid, x: pos.x, y: pos.y, shieldUntil: pos.shieldUntil, burnUntil: pos.burnUntil, seenAt: pos.seenAt,
      name: m.nick_name ?? String(uid), power: num(m.power), tc: m.town_center_level,
      aid: num(m.aid), tag: m.tag, avatar: avatarSrc(m.avatar_url), rank: m.alliance_rank,
    });
  }

  const alliances = new Map<number, MapAlliance>();
  for (const a of board) {
    const aid = Number(a.aid);
    alliances.set(aid, { aid, abbr: a.abbr ?? String(aid), name: a.name, tag: tagOfAid(aid) ?? null, power: num(a.power), rank: a.power_rank });
  }
  for (const t of ALLIANCES) if (!alliances.has(t.aid)) alliances.set(t.aid, { aid: t.aid, abbr: t.tag, name: null, tag: t.tag, power: null, rank: null });
  for (const c of all) { // alliances outside the top 100 that someone belongs to
    const aid = num(c.aid);
    if (aid && !alliances.has(aid)) alliances.set(aid, { aid, abbr: c.abbr ?? String(aid), name: null, tag: null, power: null, rank: null });
  }

  return {
    cities: [...cities.values()],
    alliances: [...alliances.values()],
    now: Date.now(),
    positionsAt: all.length ? iso(all.reduce((a, b) => (a.seen_at > b.seen_at ? a : b)).seen_at) : null,
    outposts: outposts.map((o) => ({
      id: o.outpost_id, name: o.name ?? `Outpost ${o.outpost_id}`, level: o.level, x: o.x, y: o.y,
      buff: o.buff_name ? `${o.buff_name}${o.buff_pct != null ? ` +${o.buff_pct}%` : ""}` : null,
      state: o.state, ownerAid: num(o.owner_aid), ownerAbbr: o.owner_abbr, ownerName: o.owner_name,
      endTime: iso(o.end_time), fetchedAt: iso(o.fetched_at)!,
    })),
  };
}
