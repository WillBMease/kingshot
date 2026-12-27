// How strong a player's rallies are likely to be, compared with a group of players. MightPulse has no
// rally or garrison stats, so this averages where the player stands in the group (0 = weakest,
// 100 = strongest) on six things that feed into them. All count the same: with one Bear Trap run
// to check against, no single measure clearly predicted damage better than the rest.
export type Fighter = {
  power: number | null; troopScore: number; avgEnh: number | null; avgExcl: number | null;
  govStep: number | null; charmAvg: number | null;
};

const MEASURES: ((f: Fighter) => number | null)[] = [
  (f) => f.power, (f) => f.troopScore || null, (f) => f.avgEnh, (f) => f.avgExcl, (f) => f.govStep, (f) => f.charmAvg,
];

/** Scores players against `group`. Measures we don't have for a player are left out of their average. */
export function fightScorer(group: Fighter[]): (f: Fighter) => number | null {
  const sorted = MEASURES.map((m) => group.map(m).filter((v): v is number => v != null).sort((a, b) => a - b));
  return (f) => {
    const places = MEASURES.flatMap((m, i) => {
      const v = m(f), all = sorted[i];
      if (v == null || !all.length) return [];
      const below = all.filter((x) => x < v).length, same = all.filter((x) => x === v).length;
      return [(below + same / 2) / all.length];
    });
    return places.length ? Math.round((places.reduce((a, b) => a + b, 0) / places.length) * 100) : null;
  };
}
