// Both kingdoms' fighters side by side: every player of the top alliances on each side, scored on one scale
// (lib/fightScore.ts), so alliances, depth and rally line-ups can be compared.
import { cacheLife } from "next/cache";
import { ALLIANCES, HOME, KID, TRACKED_AIDS } from "./config.ts";
import { db } from "./db.ts";
import { fightScorer } from "./fightScore.ts";
import { LONG } from "./kingdomAge.ts";
import { getOpponentAlliances } from "./neighbors.ts";
import { getReadiness, type ReadinessRow } from "./readiness.ts";

/** What a rally line-up is judged on, matching the default KvK plan: 4 leaders, then 60 joiners. */
export const LEADERS = 4, JOINERS = 60;
/** A score from which a player is a serious fighter (100 is the average of [IXO]'s ten strongest). */
export const STRONG = 75;

export type Enemy = {
  uid: number; name: string; avatar: string | null; abbr: string | null; power: number | null; troop: string;
  heroes: { name: string; excl: number | null }[]; killsRank: number | null;
  score: number | null;  // on our scale
  above: number;         // how many of our members are stronger
  gain7: number | null;  // power gained over about a week
};
export type AllianceSide = {
  aid: number; tag: string | null; abbr: string; name: string | null; ours: boolean; home: boolean;
  power: number; gain7: number | null; members: number;
  top20: number;            // combined power of the 20 strongest
  t10: number;              // members with tier 10 troops or better
  strong: number;           // members scoring at least STRONG
  leaders: number; joiners: number; // average score of the best LEADERS, and of the next JOINERS
  exclusive: number;        // average exclusive gear level
};
export type Duel = { aid: number; abbr: string; leaders: number; joiners: number; ahead: number; of: number };
export type Depth = { n: number; us: number; them: number };
export type Matchup = {
  alliances: AllianceSide[];          // both sides, strongest first
  duels: { home: AllianceSide; rows: Duel[] } | null; // [IXO] against each of their strongest alliances, place by place
  best: Depth[];                      // of the n highest scores in both kingdoms, how many each side has
  power: Depth[];                     // combined power of each side's n strongest
  enemies: Enemy[]; players: { us: number; them: number }; ours: number;
};

type Fighter = ReadinessRow & { aid: number; abbr: string; ours: boolean; s: number };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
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

async function playerPowerBefore(kid: number, uids: number[]): Promise<Map<number, number>> {
  const { rows } = await (await db()).query<{ uid: string; power: string }>(
    `SELECT DISTINCT ON (m.uid) m.uid, m.power FROM roster.watch_members m JOIN roster.watch_snapshots s ON s.id = m.snapshot_id
     WHERE m.uid = ANY($1::bigint[]) AND s.kid = $2 AND m.power IS NOT NULL
       AND s.taken_at <= now() - interval '6 days 12 hours' AND s.taken_at > now() - interval '9 days'
     ORDER BY m.uid, s.taken_at DESC`, [uids, kid]);
  return new Map(rows.map((r) => [Number(r.uid), Number(r.power)]));
}

export async function getMatchup(opponent: number): Promise<Matchup | null> {
  "use cache: remote";
  cacheLife(LONG); // full rosters are taken once a day, and reading ~30 of them is heavy
  const [theirs, others] = await Promise.all([getOpponentAlliances(opponent), getOpponentAlliances(KID)]);
  if (!theirs.length) return null;
  const sides = [
    ...ALLIANCES.map((a) => ({ aid: a.aid, tag: a.tag as string | null, abbr: a.tag, name: null as string | null, power: null as number | null, ours: true })),
    ...others.filter((a) => !TRACKED_AIDS.has(a.aid)).map((a) => ({ aid: a.aid, tag: null, abbr: a.abbr ?? "?", name: a.name, power: a.power, ours: true })),
    ...theirs.map((a) => ({ aid: a.aid, tag: null, abbr: a.abbr ?? "?", name: a.name, power: a.power, ours: false })),
  ];
  // A few at a time: the database pool is small.
  const rosters: (ReadinessRow[] | null)[] = [];
  for (let i = 0; i < sides.length; i += 4)
    rosters.push(...await Promise.all(sides.slice(i, i + 4).map(async (s) => (await getReadiness(s.tag ?? { aid: s.aid }))?.rows ?? null)));
  const home = rosters[0] ?? [];
  if (!home.length) return null;
  const score = fightScorer(home);
  const seen = new Set<number>(); // someone who moved between two rosters the same day counts once
  const all: Fighter[] = sides.flatMap((s, i) => (rosters[i] ?? []).flatMap((r) => (seen.has(r.uid) ? [] : (seen.add(r.uid), [{ ...r, aid: s.aid, abbr: s.abbr, ours: s.ours, s: score(r) ?? 0 }]))));
  const gains = await weekGains(sides.map((s) => s.aid));

  const scoresOf = (aid: number) => all.filter((f) => f.aid === aid).map((f) => f.s).sort(desc);
  const alliances = sides.flatMap((s): AllianceSide[] => {
    const f = all.filter((x) => x.aid === s.aid);
    if (!f.length) return [];
    const powers = f.map((x) => x.power ?? 0).sort(desc), scores = scoresOf(s.aid);
    const power = s.power ?? powers.reduce((a, b) => a + b, 0);
    return [{
      aid: s.aid, tag: s.tag, abbr: s.abbr, name: s.name, ours: s.ours, home: s.aid === HOME.aid,
      power, gain7: gains.get(s.aid) ?? null, members: f.length,
      top20: powers.slice(0, 20).reduce((a, b) => a + b, 0), t10: f.filter((x) => x.troopScore >= 10).length,
      strong: scores.filter((x) => x >= STRONG).length, leaders: mean(scores.slice(0, LEADERS)),
      joiners: mean(scores.slice(LEADERS, LEADERS + JOINERS)), exclusive: mean(f.flatMap((x) => (x.avgExcl != null ? [x.avgExcl] : []))),
    }];
  }).sort((a, b) => b.power - a.power);

  const mine = scoresOf(HOME.aid), homeSide = alliances.find((a) => a.home);
  const rows = alliances.filter((a) => !a.ours).slice(0, 6).map((a): Duel => {
    const s = scoresOf(a.aid), of = Math.min(LEADERS + JOINERS, mine.length, s.length);
    return { aid: a.aid, abbr: a.abbr, leaders: a.leaders, joiners: a.joiners, of, ahead: mine.slice(0, of).filter((x, i) => x > s[i]).length };
  });

  const ranked = [...all].sort((a, b) => b.s - a.s);
  const count = (list: Fighter[], ours: boolean) => list.filter((f) => f.ours === ours).length;
  const power = (ours: boolean, n: number) => all.filter((f) => f.ours === ours).map((f) => f.power ?? 0).sort(desc).slice(0, n).reduce((a, b) => a + b, 0);
  const top = ranked.filter((f) => !f.ours).slice(0, 25);
  const was = await playerPowerBefore(opponent, top.map((f) => f.uid));
  return {
    alliances, duels: homeSide && rows.length ? { home: homeSide, rows } : null,
    best: [10, 25, 50, 100, 200].map((n) => ({ n, us: count(ranked.slice(0, n), true), them: count(ranked.slice(0, n), false) })),
    power: [10, 25, 50, 100, 300, 1000].filter((n) => n <= Math.min(count(all, true), count(all, false))).map((n) => ({ n, us: power(true, n), them: power(false, n) })),
    enemies: top.map((f) => ({
      uid: f.uid, name: f.name, avatar: f.avatar, abbr: f.abbr, power: f.power, troop: f.troop, killsRank: f.killsRank || null,
      heroes: f.heroes.map((h) => ({ name: h.name, excl: h.excl })), score: f.s, above: mine.filter((o) => o > f.s).length,
      gain7: f.power != null && was.has(f.uid) ? f.power - was.get(f.uid)! : null,
    })),
    players: { us: count(all, true), them: count(all, false) }, ours: mine.length,
  };
}
