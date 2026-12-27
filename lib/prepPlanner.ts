// How to spread what you've saved over the preparation days so it opens the most personal chests. An item
// scores the same on every day it counts, so moving it costs nothing: only the chests change. Pure functions.
import { CHESTS, chestsAt, PREP_ITEMS, pointsFor, type PrepItem } from "./kvkPrep.ts";

export type DayPlan = { day: number; points: number; chests: number; next: number | null; items: { key: string; label: string; unit: string; amount: number; points: number; moved: boolean }[] };
export type SpreadPlan = { total: number; chests: number; days: DayPlan[] };

const DAYS = [1, 2, 3, 4, 5];
type Stock = { item: PrepItem; amount: number; each: number; value: number };

/** Every choice of chests per day that these items could pay for, most chests first (full days break ties). */
function goals(stock: Stock[]): number[][] {
  // Enough for every group of days? Then there's a way to split it (Hall's condition).
  const groups = Array.from({ length: 31 }, (_, i) => i + 1).map((mask) => ({
    days: DAYS.filter((d) => mask & (1 << (d - 1))), have: stock.filter((s) => s.item.days.some((d) => mask & (1 << (d - 1)))).reduce((a, s) => a + s.value, 0),
  }));
  const out: number[][] = [];
  for (let n = 0; n < 4 ** 5; n++) {
    const g = DAYS.map((_, i) => Math.floor(n / 4 ** i) % 4);
    if (groups.every((x) => x.days.reduce((a, d) => a + (g[d - 1] ? CHESTS[d - 1][g[d - 1] - 1] : 0), 0) <= x.have + 1e-6)) out.push(g);
  }
  const rank = (g: number[]) => g.reduce((a, x) => a + x, 0) * 10 + g.filter((x) => x === 3).length;
  return out.sort((a, b) => rank(b) - rank(a));
}

/** Points of each item on each day that reach the goal, keeping items on their best day where possible. */
function split(stock: Stock[], goal: number[], slack: number): number[][] {
  const need = goal.map((g, i) => (g ? CHESTS[i][g - 1] * slack : 0)), left = stock.map((s) => s.value), x = stock.map(() => DAYS.map(() => 0));
  stock.forEach((s, i) => { const d = s.item.best - 1, v = Math.min(left[i], need[d]); x[i][d] += v; left[i] -= v; need[d] -= v; });
  for (let turn = 0; turn < 500; turn++) {
    const short = need.findIndex((n) => n > 1e-6);
    if (short < 0) break;
    // Walk back from the day that's short to an item with some left, moving others along the way if needed.
    const via = new Map<number, { item: number; to: number }>(), queue = [short], seen = new Set(queue);
    let end: { item: number; to: number } | null = null;
    while (queue.length && !end) {
      const to = queue.shift()!;
      for (let i = 0; i < stock.length && !end; i++) {
        if (!stock[i].item.days.includes(to + 1)) continue;
        if (left[i] > 1e-6) { end = { item: i, to }; break; }
        for (const d of [0, 1, 2, 3, 4]) if (x[i][d] > 1e-6 && !seen.has(d)) { seen.add(d); via.set(d, { item: i, to }); queue.push(d); }
      }
    }
    if (!end) break;
    let step = Math.min(left[end.item], need[short]);
    for (let d = end.to; d !== short;) { const v = via.get(d)!; step = Math.min(step, x[v.item][d]); d = v.to; }
    left[end.item] -= step;
    x[end.item][end.to] += step;
    for (let d = end.to; d !== short;) { const v = via.get(d)!; x[v.item][d] -= step; x[v.item][v.to] += step; d = v.to; }
    need[short] -= step;
  }
  stock.forEach((s, i) => { x[i][s.item.best - 1] += left[i]; });
  return x;
}

/** Whole items only: round each day down, then hand the rest to the day that's shortest of its goal. */
function whole(stock: Stock[], x: number[][], goal: number[]): number[][] {
  const units = stock.map((s, i) => x[i].map((v) => Math.floor(v / s.each + 1e-9)));
  const points = DAYS.map((_, d) => stock.reduce((a, s, i) => a + units[i][d] * s.each, 0));
  const target = goal.map((g, i) => (g ? CHESTS[i][g - 1] : 0));
  const order = stock.map((_, i) => i).sort((a, b) => stock[b].each - stock[a].each);
  for (const i of order) {
    const s = stock[i];
    let rest = s.amount - units[i].reduce((a, b) => a + b, 0);
    while (rest > 1e-9) {
      const n = Math.min(1, rest), short = s.item.days.map((d) => d - 1).filter((d) => target[d] > points[d]).sort((a, b) => (target[b] - points[b]) - (target[a] - points[a]))[0] ?? s.item.best - 1;
      units[i][short] += n; points[short] += n * s.each; rest -= n;
    }
  }
  return units;
}

export function spread(have: Record<string, number>): SpreadPlan {
  const stock = PREP_ITEMS.flatMap((item): Stock[] => { const amount = have[item.key] ?? 0; return amount > 0 ? [{ item, amount, each: item.points * (item.per ?? 1), value: pointsFor(item, amount) }] : []; });
  let best: { units: number[][]; chests: number } | null = null;
  for (const goal of goals(stock).slice(0, 60)) {
    const want = goal.reduce((a, b) => a + b, 0);
    if (best && best.chests >= want) break;
    // Aiming a little over leaves room for items that only come whole.
    for (const slack of [1, 1.01, 1.03, 1.06]) {
      const units = whole(stock, split(stock, goal, slack), goal);
      const chests = DAYS.reduce((a, d) => a + chestsAt(d, stock.reduce((s, x, i) => s + units[i][d - 1] * x.each, 0)), 0);
      if (!best || chests > best.chests) best = { units, chests };
      if (best.chests >= want) break;
    }
  }
  const units = best?.units ?? [];
  const days = DAYS.map((day): DayPlan => {
    const items = stock.flatMap((s, i) => (units[i][day - 1] > 1e-9
      ? [{ key: s.item.key, label: s.item.label, unit: s.item.unit, amount: units[i][day - 1], points: Math.round(units[i][day - 1] * s.each), moved: s.item.best !== day }] : []));
    const points = items.reduce((a, x) => a + x.points, 0), chests = chestsAt(day, points);
    return { day, points, chests, next: chests < 3 ? CHESTS[day - 1][chests] - points : null, items };
  });
  return { total: days.reduce((a, d) => a + d.points, 0), chests: days.reduce((a, d) => a + d.chests, 0), days };
}
