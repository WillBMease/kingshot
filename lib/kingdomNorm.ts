// What's normal for a kingdom of a given age, worked out from the other kingdoms of about that age.
// Pure functions, no database.
//
// Strength is judged on the game's own top-100 boards. Total kingdom power and active players are
// not used: they count the players MightPulse happens to have looked up, which varies by kingdom.

export const METRICS = [
  { key: "top_alliances", label: "Top 100 alliances", core: true, note: "Combined power of the 100 strongest alliances: nearly every active player" },
  { key: "top_players", label: "Top 100 players", core: true, note: "Combined power of the 100 strongest players" },
  { key: "heroes", label: "Heroes", core: true, note: "Top 100 players by hero power, gear included" },
  { key: "gear", label: "Governor gear & charms", core: true, note: "Top 100 in each, added together" },
  { key: "troops", label: "Troops", core: false, note: "Top 100 players by troop power" },
  { key: "hero_gear", label: "Hero gear", core: false, note: "Top 100 players by hero gear power" },
  { key: "research", label: "Research", core: false, note: "Top 100 players by research power" },
  { key: "buildings", label: "Buildings", core: false, note: "Top 100 players by building power" },
  { key: "pets", label: "Pets", core: false, note: "Top 100 players by pet power" },
  { key: "kills", label: "Kills", core: false, note: "Top 100 players by kills. Depends on wars fought, so it says less about strength" },
] as const;
export type Metric = (typeof METRICS)[number]["key"];
export type Values = Partial<Record<Metric, number | null>>;
export type Reading = { kid: number; age: number; v: Values };

const WINDOW = 0.25;   // peers: ages within about 25% of the kingdom's (on a log scale)
const MAX_PEERS = 80;  // the nearest ones
const MIN_PEERS = 12;

export type Normal = { expected: number; low: number; high: number; n: number; percentile: (value: number) => number };

const quantile = (sorted: number[], q: number) => {
  const i = (sorted.length - 1) * q, lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
};

/**
 * Peers sorted by age → what's normal at `age`. Kingdoms grow over the window, so a straight line is fitted
 * (log power against log age) and each peer is judged by how far it sits from that line, rather than
 * comparing a 60-day-old kingdom with a 75-day-old one directly. low/high hold the middle half.
 */
export function normalAt(sorted: { kid: number; age: number; value: number }[], age: number, exclude?: number): Normal | null {
  if (!(age > 0)) return null;
  const la = Math.log(age);
  // Walk outwards from the kingdom's age to the nearest peers.
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m].age < age) lo = m + 1; else hi = m; }
  const xs: number[] = [], ys: number[] = [];
  let i = lo - 1, j = lo;
  while (xs.length < MAX_PEERS) {
    const di = i >= 0 ? la - Math.log(sorted[i].age) : Infinity, dj = j < sorted.length ? Math.log(sorted[j].age) - la : Infinity;
    if (Math.min(di, dj) > WINDOW) break;
    const p = di <= dj ? sorted[i--] : sorted[j++];
    if (p.kid === exclude) continue;
    xs.push(Math.log(p.age) - la);
    ys.push(Math.log(p.value));
  }
  const n = xs.length;
  if (n < MIN_PEERS) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = sxx > 1e-9 ? xs.reduce((a, x, k) => a + (x - mx) * (ys[k] - my), 0) / sxx : 0;
  const at = my - slope * mx; // the line's value at this age
  const res = ys.map((y, k) => y - (at + slope * xs[k])).sort((a, b) => a - b);
  return {
    expected: Math.exp(at + quantile(res, 0.5)), low: Math.exp(at + quantile(res, 0.25)), high: Math.exp(at + quantile(res, 0.75)), n,
    percentile: (value) => {
      const r = Math.log(value) - at;
      const below = res.filter((x) => x < r).length, same = res.filter((x) => x === r).length;
      return ((below + same / 2) / n) * 100;
    },
  };
}

export type Judged = { value: number; expected: number; low: number; high: number; ratio: number; pct: number; n: number };
export type Rating = { score: number | null; by: Partial<Record<Metric, Judged>> };

/** Peers for every metric, sorted by age once so many kingdoms can be judged quickly. */
export function peerSet(readings: Reading[]) {
  const sorted = readings.filter((r) => r.age > 0).sort((a, b) => a.age - b.age);
  return Object.fromEntries(METRICS.map((m) => [m.key,
    sorted.flatMap((r) => ((r.v[m.key] ?? 0) > 0 ? [{ kid: r.kid, age: r.age, value: r.v[m.key]! }] : []))])) as Record<Metric, { kid: number; age: number; value: number }[]>;
}
export type PeerSet = ReturnType<typeof peerSet>;

/** One reading against its peers. `score` is the average percentile over the core metrics (50 = typical). */
export function rate(peers: PeerSet, r: Reading): Rating {
  const by: Rating["by"] = {};
  for (const m of METRICS) {
    const value = r.v[m.key];
    if (!value || value <= 0) continue;
    const n = normalAt(peers[m.key], r.age, r.kid);
    if (n) by[m.key] = { value, expected: n.expected, low: n.low, high: n.high, ratio: value / n.expected - 1, pct: n.percentile(value), n: n.n };
  }
  const core = METRICS.filter((m) => m.core).flatMap((m) => (by[m.key] ? [by[m.key]!.pct] : []));
  return { score: core.length >= 3 ? core.reduce((a, b) => a + b, 0) / core.length : null, by };
}

export type Verdict = { label: string; tone: "good" | "muted" | "warn" };
export function verdict(score: number): Verdict {
  if (score >= 85) return { label: "Much stronger", tone: "good" };
  if (score >= 65) return { label: "Stronger", tone: "good" };
  if (score > 35) return { label: "Normal", tone: "muted" };
  if (score > 15) return { label: "Weaker", tone: "warn" };
  return { label: "Much weaker", tone: "warn" };
}
