// Kingdom-wide roster movement: who joined, left or switched alliances among the tracked and top
// alliances, from roster.roster_changes (recorded at collection time by lib/collect.ts).
import { db } from "./db.ts";
import { NO_ALLIANCE, tagOfAid } from "./config.ts";
import { avatarSrc } from "./format.ts";

const HOUR = 3_600_000;
/** A leave and a join of the same player this close together count as one move. */
const PAIR_MS = 36 * HOUR;

export type Side = { aid: number | null; label: string; tracked: boolean; watched: boolean };
export type Move = {
  at: string; // when it was first seen (the change happened since `prevAt`)
  prevAt: string;
  uid: number; name: string; power: number | null; avatar: string | null;
  wasName: string | null; // the name at the time of the move, when they've been renamed since
  from: Side | null; // null = came from outside the alliances we follow
  to: Side | null;   // null = went somewhere we haven't seen yet
  kind: "move" | "join" | "leave";
};
export type FlowRow = { aid: number; label: string; tracked: boolean; joined: number; left: number; net: number; netPower: number };
export type Moves = { days: number; since: string; moves: Move[]; flow: FlowRow[] };

type ChangeRow = { at: string; prev_at: string; aid: number; abbr: string | null; uid: number; kind: "join" | "leave"; nick_name: string | null; power: number | null };

const side = (aid: number, abbr: string | null, watched = true): Side => {
  const tag = tagOfAid(aid);
  return { aid, label: tag ?? abbr ?? String(aid), tracked: !!tag, watched };
};

export async function getMoves(days = 14): Promise<Moves> {
  const pool = await db();
  const since = new Date(Date.now() - days * 24 * HOUR).toISOString();
  const { rows } = await pool.query<ChangeRow>(
    "SELECT * FROM roster.roster_changes WHERE at >= $1 ORDER BY uid, at", [since]);

  // Where unpaired leavers went: the away lookup after they left (alliances outside the top 15).
  const leaverIds = [...new Set(rows.filter((r) => r.kind === "leave").map((r) => r.uid))];
  const { rows: away } = leaverIds.length ? await pool.query<{ uid: number; taken_at: string; aid: number | null; alliance_abbr: string | null; avatar_url: string | null }>(
    "SELECT uid, taken_at, aid, alliance_abbr, avatar_url FROM roster.outside_snapshots WHERE uid = ANY($1::bigint[]) AND taken_at >= $2 ORDER BY taken_at",
    [leaverIds, since]) : { rows: [] };
  // Latest avatar for everyone in the feed.
  const ids = [...new Set(rows.map((r) => r.uid))];
  const { rows: avatars } = ids.length ? await pool.query<{ uid: number; avatar_url: string | null }>(
    // roster.avatars has each player's latest; older roster rows still carry their own.
    `SELECT DISTINCT ON (uid) uid, avatar_url FROM (
       SELECT uid, avatar_url, 1 AS pri, 0::bigint AS k FROM roster.avatars WHERE uid = ANY($1::bigint[])
       UNION ALL SELECT uid, avatar_url, 2, snapshot_id FROM roster.member_snapshots WHERE uid = ANY($1::bigint[])
       UNION ALL SELECT uid, avatar_url, 2, snapshot_id FROM roster.watch_members WHERE uid = ANY($1::bigint[])) x
     WHERE avatar_url IS NOT NULL ORDER BY uid, pri, k DESC`, [ids]) : { rows: [] };
  const avatarOf = new Map(avatars.map((a) => [a.uid, a.avatar_url]));

  const moves: Move[] = [];
  const byUid = new Map<number, ChangeRow[]>();
  for (const r of rows) byUid.set(r.uid, [...(byUid.get(r.uid) ?? []), r]);
  for (const [uid, list] of byUid) {
    const used = new Set<ChangeRow>();
    for (const r of list) {
      if (used.has(r)) continue;
      used.add(r);
      // Pair with the nearest opposite change of this player within PAIR_MS (in either order).
      const mate = list.find((o) => !used.has(o) && o.kind !== r.kind && o.aid !== r.aid
        && Math.abs(Date.parse(o.at) - Date.parse(r.at)) <= PAIR_MS);
      if (mate) used.add(mate);
      const leave = r.kind === "leave" ? r : mate;
      const join = r.kind === "join" ? r : mate;
      let to: Side | null = join ? side(Number(join.aid), join.abbr) : null;
      if (!join && leave) {
        const seen = away.find((a) => a.uid === uid && Date.parse(a.taken_at) >= Date.parse(leave.prev_at));
        if (seen) to = seen.aid ? side(seen.aid, seen.alliance_abbr, false) : { aid: null, label: NO_ALLIANCE, tracked: false, watched: false };
      }
      const last = join ?? leave!;
      moves.push({
        at: [join?.at, leave?.at].filter(Boolean).sort().at(-1)!,
        prevAt: [join?.prev_at, leave?.prev_at].filter(Boolean).sort()[0]!,
        uid, name: last.nick_name ?? String(uid), wasName: null, power: last.power, avatar: avatarSrc(avatarOf.get(uid) ?? null),
        from: leave ? side(Number(leave.aid), leave.abbr) : null,
        to,
        kind: join && leave ? "move" : join ? "join" : "leave",
      });
    }
  }
  moves.sort((a, b) => b.at.localeCompare(a.at));

  // Show everyone under their current name: the newest roster row or away lookup that has one.
  const { rows: current } = ids.length ? await pool.query<{ uid: number; name: string }>(
    `SELECT DISTINCT ON (uid) uid, name FROM (
       (SELECT DISTINCT ON (m.uid) m.uid, m.nick_name AS name, s.taken_at AS seen FROM roster.member_snapshots m
         JOIN roster.snapshots s ON s.id = m.snapshot_id WHERE m.uid = ANY($1::bigint[]) AND m.nick_name IS NOT NULL
         ORDER BY m.uid, m.snapshot_id DESC)
       UNION ALL
       (SELECT DISTINCT ON (m.uid) m.uid, m.nick_name, s.taken_at FROM roster.watch_members m
         JOIN roster.watch_snapshots s ON s.id = m.snapshot_id WHERE m.uid = ANY($1::bigint[]) AND m.nick_name IS NOT NULL
         ORDER BY m.uid, m.snapshot_id DESC)
       UNION ALL
       (SELECT DISTINCT ON (uid) uid, nick_name, taken_at FROM roster.outside_snapshots
         WHERE uid = ANY($1::bigint[]) AND nick_name IS NOT NULL ORDER BY uid, taken_at DESC)) x
     ORDER BY uid, seen DESC`, [ids]) : { rows: [] };
  const nameNow = new Map(current.map((c) => [Number(c.uid), c.name]));
  for (const m of moves) {
    const now = nameNow.get(m.uid);
    if (now && now !== m.name) { m.wasName = m.name; m.name = now; }
  }

  // Net flow per alliance over the period.
  const flow = new Map<number, FlowRow>();
  const bump = (s: Side | null, dir: 1 | -1, power: number | null) => {
    if (!s?.aid || !s.watched) return;
    const f = flow.get(s.aid) ?? { aid: s.aid, label: s.label, tracked: s.tracked, joined: 0, left: 0, net: 0, netPower: 0 };
    if (dir > 0) f.joined++; else f.left++;
    f.net += dir;
    f.netPower += dir * (power ?? 0);
    flow.set(s.aid, f);
  };
  for (const m of moves) { bump(m.to, 1, m.power); bump(m.from, -1, m.power); }
  return {
    days, since, moves,
    flow: [...flow.values()].sort((a, b) => Number(b.tracked) - Number(a.tracked) || b.netPower - a.netPower),
  };
}
