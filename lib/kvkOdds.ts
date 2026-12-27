// What last season's finished KvK pairs say about a matchup: the odds of winning the preparation phase
// from how far ahead one kingdom is, how much each day is worth, and how safe a lead is after each day.
// Pure functions, no database.
import { METRICS, type Values } from "./kingdomNorm.ts";

/** One finished pair. `days` holds each preparation day's points as [day, a's, b's]. */
export type PairResult = { kidA: number; kidB: number; a: Values; b: Values; scoreA: number; scoreB: number; days: [number, number, number][] };

const CORE = METRICS.filter((m) => m.core);
const SIMILAR = 150;    // how many of the most similar pairs to count
const MIN_PAIRS = 60;
const NEWEST = 40;     // the season's newest kingdoms (or pairs), about as old then as ours is in its first KvK

/**
 * How far `a` is ahead of `b` overall: the average gap over the core strengths, as a log ratio
 * (0.05 ≈ 5% ahead, negative = behind). Null when too few are known for both.
 */
export function leadOf(a: Values, b: Values): number | null {
  const gaps = CORE.flatMap((m) => { const x = a[m.key], y = b[m.key]; return x && y && x > 0 && y > 0 ? [Math.log(x / y)] : []; });
  return gaps.length >= 3 ? gaps.reduce((s, g) => s + g, 0) / gaps.length : null;
}

export type Similar = { n: number; won: number };

/** Of the pairs whose gap was closest to `gap` in size, how often the side in our position (ahead or behind) won. */
function similar(pairs: { gap: number; won: boolean }[], gap: number): Similar {
  const near = pairs.map((p) => ({ size: Math.abs(p.gap), strongerWon: p.won === p.gap > 0 }))
    .sort((x, y) => Math.abs(x.size - Math.abs(gap)) - Math.abs(y.size - Math.abs(gap))).slice(0, SIMILAR);
  return { n: near.length, won: near.filter((p) => p.strongerWon === gap >= 0).length };
}

/** Steepness of the curve chance = 1 / (1 + e^(−k·gap)) that fits the pairs best (Newton's method). */
export function steepness(pairs: { gap: number; won: boolean }[]): number {
  let k = 1;
  for (let i = 0; i < 50; i++) {
    let slope = 0, bend = 1e-6; // a whisper of damping, so perfectly one-sided data can't run away
    for (const p of pairs) {
      const q = 1 / (1 + Math.exp(-k * p.gap));
      slope += p.gap * ((p.won ? 1 : 0) - q);
      bend += p.gap * p.gap * q * (1 - q);
    }
    const step = Math.max(-20, Math.min(20, slope / bend));
    k += step;
    if (Math.abs(step) < 1e-6) break;
  }
  return k;
}

export type Odds = {
  low: number; high: number; // two readings of the same pairs: the fitted curve, and the most similar pairs
  gap: number; similar: Similar; pairs: number;
};

/** Our chance of winning the preparation phase, given how far ahead we are (leadOf). */
export function prepOdds(results: PairResult[], gap: number | null): Odds | null {
  if (gap == null) return null;
  const pairs = results.flatMap((r) => { const g = leadOf(r.a, r.b); return g == null || g === 0 || r.scoreA === r.scoreB ? [] : [{ gap: g, won: r.scoreA > r.scoreB }]; });
  if (pairs.length < MIN_PAIRS) return null;
  const curve = 1 / (1 + Math.exp(-steepness(pairs) * gap)), near = similar(pairs, gap), counted = near.won / near.n;
  return { low: Math.min(curve, counted), high: Math.max(curve, counted), gap, similar: near, pairs: pairs.length };
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const quarter = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.round((s.length - 1) * q)] ?? 0; };

/** Pairs with points for all five days on both sides. */
const complete = (results: PairResult[]) => results.filter((r) => r.scoreA !== r.scoreB && [1, 2, 3, 4, 5].every((d) => r.days.some((x) => x[0] === d && x[1] > 0 && x[2] > 0)));
const dayOf = (r: PairResult, d: number) => r.days.find((x) => x[0] === d)!;
/** Points of each side over the first `d` days. */
const upTo = (r: PairResult, d: number): [number, number] => r.days.filter((x) => x[0] <= d).reduce<[number, number]>((s, x) => [s[0] + x[1], s[1] + x[2]], [0, 0]);

export type DayFact = {
  day: number;
  share: number;       // of a kingdom's preparation points, for the middle kingdom
  winnerWon: number;   // share of pairs where this day's winner won overall
  leaderWon: number;   // share of pairs where whoever led after this day won overall
};
export type DayFacts = { pairs: number; days: DayFact[]; sweeps: number };

export function dayFacts(results: PairResult[]): DayFacts | null {
  const full = complete(results);
  if (full.length < MIN_PAIRS) return null;
  const share = (test: (r: PairResult) => boolean) => full.filter(test).length / full.length;
  return {
    pairs: full.length,
    sweeps: share((r) => r.days.every((x) => x[1] > x[2]) || r.days.every((x) => x[1] < x[2])),
    days: [1, 2, 3, 4, 5].map((day) => ({
      day,
      share: median(full.flatMap((r) => { const [a, b] = upTo(r, 5), x = dayOf(r, day); return [x[1] / a, x[2] / b]; })),
      winnerWon: share((r) => { const x = dayOf(r, day); return x[1] > x[2] === r.scoreA > r.scoreB; }),
      leaderWon: share((r) => { const [a, b] = upTo(r, day); return a > b === r.scoreA > r.scoreB; }),
    })),
  };
}

/** Once scoring has started: how often a side with our lead (or deficit) after `day` days won in the end. */
export function oddsAfter(results: PairResult[], day: number, ours: number, theirs: number): Similar | null {
  const full = complete(results);
  if (full.length < MIN_PAIRS || !(ours > 0) || !(theirs > 0)) return null;
  return similar(full.map((r) => { const [a, b] = upTo(r, day); return { gap: Math.log(a / b), won: r.scoreA > r.scoreB }; }), Math.log(ours / theirs));
}

/** What the two sides of the season's newest pairs finished on: `won` is the score to aim for. */
export type Winning = { pairs: number; won: number; lost: number };
export function winningScore(results: PairResult[]): Winning | null {
  const newest = complete(results).sort((x, y) => Math.max(y.kidA, y.kidB) - Math.max(x.kidA, x.kidB)).slice(0, NEWEST);
  if (newest.length < NEWEST) return null;
  const both = newest.map((r) => upTo(r, 5));
  return { pairs: NEWEST, won: median(both.map((x) => Math.max(...x))), lost: median(both.map((x) => Math.min(...x))) };
}

export type Typical = { n: number; total: number; low: number; high: number; days: number[] };

/**
 * What the season's newest kingdoms scored: middle total, the middle half's range, and each day. They were
 * about as old as a kingdom in its first KvK is now, so they're the fairest guide to what ours will score.
 * (Matching on today's strength wouldn't work: everyone who fought last season has grown since.)
 */
export function typicalScore(results: PairResult[]): Typical | null {
  const newest = complete(results).flatMap((r) => [{ kid: r.kidA, days: r.days.map((x) => x[1]) }, { kid: r.kidB, days: r.days.map((x) => x[2]) }])
    .sort((x, y) => y.kid - x.kid).slice(0, NEWEST);
  if (newest.length < NEWEST) return null;
  const totals = newest.map((k) => k.days.reduce((a, b) => a + b, 0));
  return { n: NEWEST, total: median(totals), low: quarter(totals, 0.25), high: quarter(totals, 0.75), days: [0, 1, 2, 3, 4].map((d) => median(newest.map((k) => k.days[d]))) };
}
