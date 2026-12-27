// Kingdoms compared with others of the same age: strength ratings, the typical growth path, and what the
// last KvK season says about which strengths win. Data: roster.kingdom_stats and roster.kvk_results.
import { cacheLife } from "next/cache";
import { KID } from "./config.ts";
import { db } from "./db.ts";
import type { PairResult } from "./kvkOdds.ts";
import { METRICS, normalAt, peerSet, rate, type Metric, type PeerSet, type Rating, type Reading, type Values } from "./kingdomNorm.ts";

const DAY = 86_400_000;
/** The source changes once a day and is large, so keep results for hours rather than minutes. */
export const LONG = { stale: 300, revalidate: 3 * 3600, expire: 86_400 } as const;

const COLUMNS = "top_players, top_alliances, heroes, gov_gear, charms, troops, hero_gear, research, buildings, pets, kills";
type Row = { kid: number; day: string; taken_at: string; opened_on: string } & Record<string, number | null>;
type Dated = Reading & { day: string; openedOn: string };

function toReading(r: Row): Dated {
  const v: Values = {};
  for (const m of METRICS) v[m.key] = m.key === "gear"
    ? (r.gov_gear != null && r.charms != null ? Number(r.gov_gear) + Number(r.charms) : null)
    : r[m.key] != null ? Number(r[m.key]) : null;
  return { kid: r.kid, day: r.day, openedOn: r.opened_on, v, age: (Date.parse(r.taken_at) - Date.parse(`${r.opened_on}T00:00:00Z`)) / DAY };
}
const SELECT = `kid, day::text AS day, taken_at, opened_on::text AS opened_on, ${COLUMNS}`;

/** Every kingdom's newest reading, and the readings of `kids` over the last 60 days. */
async function load(kids: number[]): Promise<{ latest: Dated[]; past: Dated[]; before: Dated[] }> {
  const pool = await db();
  const [latest, past, before] = await Promise.all([
    pool.query<Row>(`SELECT DISTINCT ON (kid) ${SELECT} FROM roster.kingdom_stats WHERE day > current_date - 21 ORDER BY kid, day DESC`),
    pool.query<Row>(`SELECT ${SELECT} FROM roster.kingdom_stats WHERE kid = ANY($1::int[]) AND day > current_date - 60 ORDER BY day`, [kids]),
    // Each kingdom about two weeks earlier, to see who is climbing for their age.
    pool.query<Row>(`SELECT DISTINCT ON (s.kid) ${SELECT.replace("kid,", "s.kid,")} FROM roster.kingdom_stats s JOIN
        (SELECT kid, max(day) AS last FROM roster.kingdom_stats GROUP BY kid) l USING (kid)
      WHERE s.day BETWEEN l.last - 18 AND l.last - 6 ORDER BY s.kid, abs((l.last - s.day) - 13)`),
  ]);
  return { latest: latest.rows.map(toReading), past: past.rows.map(toReading), before: before.rows.map(toReading) };
}

export type RatedKingdom = {
  kid: number; ours: boolean; age: number; openedOn: string; day: string;
  score: number | null;
  change: number | null; // in rating over about two weeks
  by: Rating["by"];
};

function rateAll(latest: Dated[], before: Dated[], peers: PeerSet, only?: Set<number>): RatedKingdom[] {
  // The change compares like with like: the same set of kingdoms, each date judged only against readings from
  // that date. (Judging an old reading against today's kingdoms would mix in how kingdoms differ by opening date.)
  const old = new Map(before.map((b) => [b.kid, b]));
  const then = peerSet(before), same = peerSet(latest.filter((r) => old.has(r.kid)));
  return latest.filter((r) => !only || only.has(r.kid)).map((r) => {
    const now = rate(peers, r), b = old.get(r.kid);
    const from = b ? rate(then, b).score : null, to = b ? rate(same, r).score : null;
    return { kid: r.kid, ours: r.kid === KID, age: r.age, openedOn: r.openedOn, day: r.day, score: now.score, change: from != null && to != null ? to - from : null, by: now.by };
  });
}

export type CurvePoint = { age: number; mid: number; low: number; high: number };
export type AgeCurve = { metric: Metric; curve: CurvePoint[]; lines: { kid: number; points: [number, number][] }[] };

/** Average each point with its neighbours (shorter at the ends), so a few odd kingdoms don't kink the line. */
const smooth = (c: CurvePoint[]): CurvePoint[] => c.map((p, i) => {
  const r = Math.min(3, i, c.length - 1 - i), w = c.slice(i - r, i + r + 1);
  const avg = (f: "mid" | "low" | "high") => w.reduce((a, x) => a + x[f], 0) / w.length;
  return { age: p.age, mid: avg("mid"), low: avg("low"), high: avg("high") };
});

/** The typical path by age for each metric around `age`, with the actual path of `kids` on it. */
function curves(peers: PeerSet, past: Dated[], kids: number[], age: number): AgeCurve[] {
  const from = Math.max(10, Math.floor(age * 0.6)), to = Math.ceil(age * 1.9), step = Math.max(1, Math.round((to - from) / 45));
  return METRICS.map((m) => {
    const curve: CurvePoint[] = [];
    for (let a = from; a <= to; a += step) {
      const n = normalAt(peers[m.key], a);
      // Don't draw past the ages we have kingdoms for.
      const s = peers[m.key];
      if (n && a >= s[0].age - 1 && a <= s.at(-1)!.age + 1) curve.push({ age: a, mid: n.expected, low: n.low, high: n.high });
    }
    return { metric: m.key, curve: smooth(curve), lines: kids.map((kid) => ({ kid, points: past.filter((p) => p.kid === kid && p.v[m.key]).map((p) => [p.age, p.v[m.key]!] as [number, number]) })) };
  });
}

export type Ahead = { days: number; age: number; by: Partial<Record<Metric, { normal: number; ours: number }>> };
export type Lesson = { metric: Metric; n: number; won: number };
export type KvkLessons = {
  season: number; pairs: number; metrics: Lesson[];             // how often the kingdom ahead on it won prep
  gaps: { label: string; n: number; won: number }[];            // by how far ahead in top-100 players
} | null;

export type AgeReport = {
  us: RatedKingdom; kingdoms: number; rated: number; peers: number; from: string; to: string;
  curves: AgeCurve[]; ahead: Ahead[];
  strongest: RatedKingdom[]; weakest: RatedKingdom[]; span: [number, number]; inSpan: number;
  lessons: KvkLessons;
};

const slim = (r: RatedKingdom): RatedKingdom => ({ ...r, by: Object.fromEntries(METRICS.filter((m) => m.core).flatMap((m) => (r.by[m.key] ? [[m.key, r.by[m.key]]] : []))) });

export async function getAgeReport(): Promise<AgeReport | null> {
  "use cache: remote";
  cacheLife(LONG);
  const { latest, past, before } = await load([KID]);
  const peers = peerSet(latest);
  const mine = latest.find((r) => r.kid === KID);
  if (!mine) return null;
  const span: [number, number] = [Math.round(mine.age * 0.6), Math.round(mine.age * 1.6)];
  const near = rateAll(latest.filter((r) => r.kid === KID || (r.age >= span[0] && r.age <= span[1])), before, peers);
  const us = near.find((r) => r.ours)!;
  const ranked = near.filter((r) => r.score != null).sort((a, b) => b.score! - a.score!);
  const days = latest.map((r) => r.day).sort();
  return {
    us, kingdoms: latest.length, rated: ranked.length, peers: us.by.top_players?.n ?? 0, from: days[0], to: days.at(-1)!,
    curves: curves(peers, past, [KID], mine.age),
    ahead: [30, 60, 90, 180].flatMap((d) => {
      const age = mine.age + d;
      const by: Ahead["by"] = {};
      for (const m of METRICS) {
        const s = peers[m.key], n = s.length && s.at(-1)!.age >= age ? normalAt(s, age) : null;
        if (n && us.by[m.key]) by[m.key] = { normal: n.expected, ours: n.expected * (1 + us.by[m.key]!.ratio) };
      }
      return Object.keys(by).length ? [{ days: d, age: Math.round(age), by }] : [];
    }),
    strongest: ranked.slice(0, 15).map(slim), weakest: ranked.slice(-15).reverse().map(slim), span, inSpan: near.length,
    lessons: await lessons(latest),
  };
}

/** Ratings of a few kingdoms (the neighbours table), by number. */
export async function getRatings(kids: number[]): Promise<RatedKingdom[]> {
  "use cache: remote";
  cacheLife(LONG);
  const { latest, before } = await load([]);
  return rateAll(latest, before, peerSet(latest), new Set(kids)).map(slim);
}

export type KingdomAge = { me: RatedKingdom; us: RatedKingdom | null; curves: AgeCurve[]; opponent: number | null; season: number | null };

/** One kingdom next to ours, each against its own age. */
export async function getKingdomAge(kid: number): Promise<KingdomAge | null> {
  "use cache: remote";
  cacheLife(LONG);
  if (!Number.isSafeInteger(kid)) return null;
  const { latest, past, before } = await load([kid, KID]);
  const peers = peerSet(latest);
  const rated = rateAll(latest, before, peers, new Set([kid, KID]));
  const me = rated.find((r) => r.kid === kid);
  if (!me) return null;
  const { rows: [pair] } = await (await db()).query<{ season: number; opponent: number | null }>(
    "SELECT season, opponent FROM roster.kvk_pairs WHERE kid = $1 ORDER BY season DESC LIMIT 1", [kid]);
  return { me, us: rated.find((r) => r.ours) ?? null, curves: curves(peers, past, [KID, kid], me.age), opponent: pair?.opponent ?? null, season: pair?.season ?? null };
}

/** Every finished pair of the last season we have results for, with both kingdoms' current strengths. */
export async function pastPairs(): Promise<{ season: number; pairs: PairResult[]; latest: Map<number, Values> } | null> {
  const [{ latest }, { rows }] = await Promise.all([load([]), (await db()).query<{
    season: number; kid: number; opponent: number; score: string; opponent_score: string; days: [number, number | null, number | null][] | null;
  }>(
    `SELECT season, kid, opponent, score, opponent_score, days FROM roster.kvk_results
     WHERE final AND season = (SELECT max(season) FROM roster.kvk_results WHERE final) AND score IS NOT NULL AND opponent_score IS NOT NULL`)]);
  if (!rows.length) return null;
  const by = new Map(latest.map((r) => [r.kid, r.v]));
  return {
    season: rows[0].season, latest: by,
    pairs: rows.flatMap((r) => {
      const a = by.get(r.kid), b = by.get(r.opponent);
      return a && b ? [{ kidA: r.kid, kidB: r.opponent, a, b, scoreA: Number(r.score), scoreB: Number(r.opponent_score), days: (r.days ?? []).map(([d, x, y]): [number, number, number] => [Number(d), Number(x ?? 0), Number(y ?? 0)]).sort((x, y) => x[0] - y[0]) }] : [];
    }),
  };
}

/** For every finished pair: did the kingdom that's ahead on each measure win the prep phase? */
async function lessons(latest: Dated[]): Promise<KvkLessons> {
  const { rows } = await (await db()).query<{ season: number; kid: number; opponent: number; score: number; opponent_score: number }>(
    `SELECT season, kid, opponent, score, opponent_score FROM roster.kvk_results
     WHERE final AND season = (SELECT max(season) FROM roster.kvk_results WHERE final) AND score IS NOT NULL AND opponent_score IS NOT NULL AND score <> opponent_score`);
  const by = new Map(latest.map((r) => [r.kid, r]));
  const pairs = rows.flatMap((r) => { const a = by.get(r.kid), b = by.get(r.opponent); return a && b ? [{ a, b, aWon: Number(r.score) > Number(r.opponent_score) }] : []; });
  if (pairs.length < 20) return null;
  const metrics = METRICS.map((m): Lesson => {
    const known = pairs.filter((p) => p.a.v[m.key] && p.b.v[m.key] && p.a.v[m.key] !== p.b.v[m.key]);
    return { metric: m.key, n: known.length, won: known.filter((p) => (p.a.v[m.key]! > p.b.v[m.key]!) === p.aWon).length };
  }).filter((l) => l.n >= 20).sort((x, y) => y.won / y.n - x.won / x.n);
  const lead = pairs.flatMap((p) => {
    const a = p.a.v.top_players, b = p.b.v.top_players;
    return a && b ? [{ gap: Math.max(a, b) / Math.min(a, b) - 1, won: (a > b) === p.aWon }] : [];
  });
  const gaps = ([["under 5%", 0, 0.05], ["5–15%", 0.05, 0.15], ["15–30%", 0.15, 0.3], ["30–60%", 0.3, 0.6], ["over 60%", 0.6, Infinity]] as const)
    .map(([label, lo, hi]) => { const g = lead.filter((l) => l.gap >= lo && l.gap < hi); return { label, n: g.length, won: g.filter((l) => l.won).length }; }).filter((g) => g.n >= 5);
  return { season: rows[0].season, pairs: pairs.length, metrics, gaps };
}
