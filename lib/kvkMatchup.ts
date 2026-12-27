// Both kingdoms' fighters side by side: every player of the top alliances on each side (lib/kvkFighters.ts),
// scored on one scale, so alliances, depth and rally line-ups can be compared.
import { cacheLife } from "next/cache";
import { HOME } from "./config.ts";
import { db } from "./db.ts";
import { LONG } from "./kingdomAge.ts";
import { getFighters, type KvkFighter } from "./kvkFighters.ts";
import { ahead, JOINERS, LEADERS, lineup, mean } from "./kvkTeams.ts";

export { JOINERS, LEADERS };

/** A score from which a player is a serious fighter (100 is the average of [IXO]'s ten strongest). */
export const STRONG = 75;

export type Enemy = {
  uid: number; name: string; avatar: string | null; abbr: string | null; power: number | null; troop: string;
  heroes: { name: string; excl: number | null }[]; killsRank: number | null;
  score: number | null;  // on our scale
  above: number;         // how many of our members are stronger
  gain7: number | null;  // power gained over about a week
  tc: number | null; killsWeek: number | null; quiet: boolean | null;
};
export type AllianceSide = {
  aid: number; tag: string | null; abbr: string; name: string | null; ours: boolean; home: boolean;
  power: number; gain7: number | null; members: number;
  top20: number;            // combined power of the 20 strongest
  t10: number;              // members with tier 10 troops or better
  strong: number;           // members scoring at least STRONG
  leaders: number; joiners: number; // average score of the best LEADERS, and of the next JOINERS
  exclusive: number;        // average exclusive gear level
  known: number; active: number;    // members with three days of readings, and how many of them grew or fought in that time
  fought: number;           // members with FOUGHT kills or more in the last week
  tc: number | null;        // the middle member's Town Center level
};
/** Kills in a week that show someone really fought. */
export const FOUGHT = 100_000;
export type Duel = { aid: number; abbr: string; leaders: number; joiners: number; ahead: number; of: number };
export type Depth = { n: number; us: number; them: number };
export type Killer = { uid: number; name: string; avatar: string | null; abbr: string; ours: boolean; kills: number; week: number; power: number };
export type Grid = { ours: string[]; theirs: string[]; cells: { ahead: number; of: number }[][] };
export type Matchup = {
  alliances: AllianceSide[];          // both sides, strongest first
  duels: { home: AllianceSide; rows: Duel[] } | null; // [IXO] against each of their strongest alliances, place by place
  best: Depth[];                      // of the n highest scores in both kingdoms, how many each side has
  power: Depth[];                     // combined power of each side's n strongest
  grid: Grid;                         // each of our top alliances against each of theirs
  killers: { ours: Killer[]; theirs: Killer[] }; // most kills over the last week
  week: { us: number; them: number }; // kills by each side over the last week
  topKills: { us: number; them: number; most: Killer | null }; // all-time kills of each side's 100 best, and who holds the most
  enemies: Enemy[]; players: { us: number; them: number }; ours: number;
};

const desc = (a: number, b: number) => b - a;

/**
 * Power each alliance gained in a week, by alliance id: its newest reading against the one closest to seven days
 * earlier, scaled to exactly seven. Ours are read hourly and theirs daily, so without scaling the spans differ.
 */
async function weekGains(aids: number[]): Promise<Map<number, number>> {
  const { rows } = await (await db()).query<{ aid: string; gain: string }>(
    `WITH r AS (
       SELECT aid, taken_at, power FROM roster.watch_snapshots WHERE aid = ANY($1::bigint[]) AND power IS NOT NULL AND taken_at > now() - interval '11 days'
       UNION ALL
       SELECT aid, taken_at, alliance_power FROM roster.snapshots WHERE aid = ANY($1::bigint[]) AND alliance_power IS NOT NULL AND taken_at > now() - interval '11 days'),
     latest AS (SELECT DISTINCT ON (aid) aid, taken_at, power FROM r ORDER BY aid, taken_at DESC)
     SELECT DISTINCT ON (l.aid) l.aid, round((l.power - r.power) * 604800 / extract(epoch FROM l.taken_at - r.taken_at)) AS gain
     FROM latest l JOIN r ON r.aid = l.aid AND r.taken_at BETWEEN l.taken_at - interval '9 days' AND l.taken_at - interval '5 days'
     ORDER BY l.aid, abs(extract(epoch FROM l.taken_at - r.taken_at) - 604800)`, [aids]);
  return new Map(rows.map((r) => [Number(r.aid), Number(r.gain)]));
}

const killer = (f: KvkFighter): Killer => ({ uid: f.uid, name: f.name, avatar: f.avatar, abbr: f.abbr, ours: f.ours, kills: f.kills ?? 0, week: f.killsWeek ?? 0, power: f.power });

export async function getMatchup(opponent: number): Promise<Matchup | null> {
  "use cache: remote";
  cacheLife(LONG);
  const f = await getFighters(opponent);
  if (!f) return null;
  const { sides, list: all } = f, gains = await weekGains(sides.map((s) => s.aid));
  const alliances = sides.flatMap((s): AllianceSide[] => {
    const m = all.filter((x) => x.aid === s.aid);
    if (!m.length) return [];
    const powers = m.map((x) => x.power).sort(desc), known = m.filter((x) => x.quiet != null), tcs = m.flatMap((x) => x.tc ?? []).sort(desc);
    return [{
      aid: s.aid, tag: s.tag, abbr: s.abbr, name: s.name, ours: s.ours, home: s.aid === HOME.aid,
      power: s.power ?? powers.reduce((a, b) => a + b, 0), gain7: gains.get(s.aid) ?? null, members: m.length,
      top20: powers.slice(0, 20).reduce((a, b) => a + b, 0), t10: m.filter((x) => x.troopScore >= 10).length,
      strong: m.filter((x) => x.score >= STRONG).length, ...lineup(m), exclusive: mean(m.flatMap((x) => x.excl ?? [])),
      known: known.length, active: known.filter((x) => !x.quiet).length, fought: m.filter((x) => (x.killsWeek ?? 0) >= FOUGHT).length,
      tc: tcs[Math.floor(tcs.length / 2)] ?? null,
    }];
  }).sort((a, b) => b.power - a.power);
  const of = (aid: number) => all.filter((x) => x.aid === aid);

  const homeSide = alliances.find((a) => a.home), mine = of(HOME.aid);
  const top6 = (ours: boolean) => alliances.filter((a) => a.ours === ours).slice(0, 6);
  const rows = top6(false).map((a): Duel => ({ aid: a.aid, abbr: a.abbr, leaders: a.leaders, joiners: a.joiners, ...ahead(mine, of(a.aid)) }));

  const count = (list: KvkFighter[], ours: boolean) => list.filter((x) => x.ours === ours).length;
  const sideOf = (ours: boolean) => all.filter((x) => x.ours === ours);
  const power = (ours: boolean, n: number) => sideOf(ours).map((x) => x.power).sort(desc).slice(0, n).reduce((a, b) => a + b, 0);
  const byKills = (ours: boolean) => sideOf(ours).sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0)).slice(0, 100);
  const byWeek = (ours: boolean) => sideOf(ours).filter((x) => (x.killsWeek ?? 0) >= FOUGHT).sort((a, b) => b.killsWeek! - a.killsWeek!).slice(0, 15).map(killer);
  const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);
  const [most] = [...byKills(true).slice(0, 1), ...byKills(false).slice(0, 1)].sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0));
  return {
    alliances, duels: homeSide && rows.length ? { home: homeSide, rows } : null,
    grid: { ours: top6(true).map((a) => a.abbr), theirs: top6(false).map((a) => a.abbr), cells: top6(true).map((a) => top6(false).map((b) => ahead(of(a.aid), of(b.aid)))) },
    killers: { ours: byWeek(true), theirs: byWeek(false) },
    week: { us: sum(sideOf(true).map((x) => x.killsWeek)), them: sum(sideOf(false).map((x) => x.killsWeek)) },
    topKills: { us: sum(byKills(true).map((x) => x.kills)), them: sum(byKills(false).map((x) => x.kills)), most: most?.kills ? killer(most) : null },
    best: [10, 25, 50, 100, 200].map((n) => ({ n, us: count(all.slice(0, n), true), them: count(all.slice(0, n), false) })),
    power: [10, 25, 50, 100, 300, 1000].filter((n) => n <= Math.min(count(all, true), count(all, false))).map((n) => ({ n, us: power(true, n), them: power(false, n) })),
    enemies: sideOf(false).slice(0, 25).map((x) => ({
      uid: x.uid, name: x.name, avatar: x.avatar, abbr: x.abbr, power: x.power, troop: x.troop, killsRank: x.killsRank, heroes: x.heroes,
      score: x.score, above: mine.filter((o) => o.score > x.score).length, gain7: x.gain7, tc: x.tc, killsWeek: x.killsWeek, quiet: x.quiet,
    })),
    players: { us: count(all, true), them: count(all, false) }, ours: mine.length,
  };
}
