// Side-by-side comparison of up to four players (members or recruits): where they stand today, how fast
// they grow, and their power over the same days. Reuses the player page's history, timeline and growth.
import { db } from "./db.ts";
import { getMemberHistory } from "./stats.ts";
import { getMemberProfile } from "./readiness.ts";
import { getTimeline } from "./timeline.ts";
import { growthOf, kingdomRank, type Growth } from "./growth.ts";
import { NO_ALLIANCE } from "./config.ts";
import type { Troops } from "./profile.ts";

export const MAX_COMPARE = 4;

export type Contender = {
  uid: number; name: string; avatar: string | null; gid: number | null;
  where: string | null;           // "[IXO]", "[ABC]", "No alliance"
  whereHref: string | null;
  power: number | null; tc: number | null; kills: number | null; vip: number | null;
  kRank: { rank: number; of: number } | null;
  growth: Growth;
  firstDate: string | null; lastDate: string | null;
  troops: Troops | null;          // only for members of our alliances (their full profile)
  heroes: number | null;          // heroes in their lineup, same
  series: [string, number | null][]; // power by day, carried forward over days with no change recorded
};

/** Parse "?ids=1,2,3" (or repeated ids=) into distinct uids, capped at MAX_COMPARE. */
export function parseIds(raw: string | string[] | undefined): number[] {
  const parts = (Array.isArray(raw) ? raw : [raw ?? ""]).flatMap((s) => s.split(","));
  const ids = parts.map((s) => Number(s.trim())).filter((n) => Number.isSafeInteger(n) && n > 0);
  return [...new Set(ids)].slice(0, MAX_COMPARE);
}

export async function getComparison(ids: number[]): Promise<{ players: Contender[]; missing: number[] }> {
  const loaded = await Promise.all(ids.map(load));
  const players = loaded.filter((p): p is Contender => !!p);
  const missing = ids.filter((_, i) => !loaded[i]);

  // Put every series on the same days, carrying each player's last reading forward (history only
  // records days where something changed) but never before their first or after their last reading.
  const dates = [...new Set(players.flatMap((p) => p.series.map(([d]) => d)))].sort();
  for (const p of players) {
    const known = new Map(p.series);
    let last: number | null = null;
    p.series = dates.map((d) => {
      if (known.get(d) != null) last = known.get(d)!;
      const inside = p.firstDate != null && p.lastDate != null && d >= p.firstDate && d <= p.lastDate;
      return [d, inside ? last : null];
    });
  }
  return { players, missing };
}

async function load(uid: number): Promise<Contender | null> {
  const m = await getMemberHistory(uid);
  if (!m) return null;
  const [timeline, kRank, profile, latest] = await Promise.all([
    getTimeline(uid, m), kingdomRank(uid), getMemberProfile(uid), latestLookup(uid)]);
  const pts = m.history.filter((h) => h.power != null);
  const last = pts.at(-1);
  const where = m.currentTag ? `[${m.currentTag}]`
    : m.away ? (m.away.where === NO_ALLIANCE ? "No alliance" : `[${m.away.where}]`) : null;
  const whereHref = m.currentTag ? `/${m.currentTag}`
    : m.away?.aid && m.away.where !== NO_ALLIANCE ? `/kingdom/${m.away.aid}` : null;
  return {
    uid, name: m.name, avatar: m.avatar, gid: m.gid, where, whereHref,
    power: m.current?.power ?? last?.power ?? null,
    tc: m.current?.town_center_level ?? last?.tc ?? null,
    kills: m.current?.kills ?? last?.kills ?? null,
    vip: profile?.vip ?? latest?.vip ?? null,
    kRank, growth: growthOf(m, timeline),
    firstDate: pts[0]?.date ?? null, lastDate: last?.date ?? null,
    troops: profile?.troops ?? null, heroes: profile ? profile.heroes.length : null,
    series: pts.map((h) => [h.date, h.power]),
  };
}

/** VIP isn't in the roster history; the newest lookup row has it for anyone we've looked up. */
async function latestLookup(uid: number): Promise<{ vip: number | null } | null> {
  const { rows: [r] } = await (await db()).query<{ vip: number | null }>(
    "SELECT vip FROM roster.player_days WHERE uid = $1 AND vip IS NOT NULL ORDER BY day DESC LIMIT 1", [uid]);
  return r ?? null;
}
