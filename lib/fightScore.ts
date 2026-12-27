// How strong a player's rallies are likely to be. MightPulse has no rally or garrison stats, so this
// combines six things that feed into them. On each one, 50 is our alliance's middle member and 100 is
// the average of our ten strongest by power, so it says how far ahead someone is, not just their place
// (places bunch up: every strong player of a whole kingdom is "top 2%"). The same scale works for our
// members and for enemies, who can score above 100. All six count the same: with one Bear Trap run to
// check against, no single one clearly predicted damage better than the rest.
export type Fighter = {
  power: number | null; troopScore: number; avgEnh: number | null; avgExcl: number | null;
  govStep: number | null; charmAvg: number | null;
};

const MEASURES: ((f: Fighter) => number | null)[] = [
  (f) => f.power, (f) => f.troopScore || null, (f) => f.avgEnh, (f) => f.avgExcl, (f) => f.govStep, (f) => f.charmAvg,
];
const TOP = 10;

/** Scores players on `ours`' scale. Measures we don't have for a player are left out of their average. */
export function fightScorer(ours: Fighter[]): (f: Fighter) => number | null {
  const top = [...ours].sort((a, b) => (b.power ?? 0) - (a.power ?? 0)).slice(0, TOP);
  const values = (group: Fighter[], m: (typeof MEASURES)[number]) => group.map(m).filter((v): v is number => v != null).sort((a, b) => a - b);
  const scales = MEASURES.flatMap((m) => {
    const all = values(ours, m), best = values(top, m);
    if (!best.length) return [];
    const mid = all[Math.floor(all.length / 2)], high = best.reduce((a, b) => a + b, 0) / best.length;
    return high > mid ? [{ m, mid, high }] : [];
  });
  return (f) => {
    const parts = scales.flatMap(({ m, mid, high }) => { const v = m(f); return v == null ? [] : [50 + (50 * (v - mid)) / (high - mid)]; });
    return parts.length ? Math.max(0, parts.reduce((a, b) => a + b, 0) / parts.length) : null;
  };
}
