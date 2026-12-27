// Who's worth attacking on battle day, and who to stay away from. Battle points only count against players
// within three Town Center levels (community guides), so the choice depends on who's asking. Pure functions.
export const TC_RANGE = 3;
export type Foe = { uid: number; name: string; avatar: string | null; aid: number; abbr: string; ours: boolean; power: number; score: number; tc: number | null; killsWeek: number | null; quiet: boolean | null; troop: string };

/** How many times stronger someone has to be, by fight score, before we call it a safe win (or a danger). */
const SAFE = 1.25;

export const inRange = (a: { tc: number | null }, b: { tc: number | null }) => a.tc != null && b.tc != null && Math.abs(a.tc - b.tc) <= TC_RANGE;

export type Hunt<T> = { inRange: number; beatable: number; targets: T[]; even: number; danger: T[] };
/** The other side's players this one could score against: the biggest they should beat, and the most dangerous. */
export function hunt<T extends Foe>(me: Foe, others: T[], take = 12): Hunt<T> | null {
  if (me.tc == null || !(me.score > 0)) return null;
  const near = others.filter((f) => f.ours !== me.ours && inRange(me, f));
  const beatable = near.filter((f) => f.score * SAFE <= me.score), danger = near.filter((f) => f.score >= me.score * SAFE);
  return {
    inRange: near.length, beatable: beatable.length, even: near.length - beatable.length - danger.length,
    // More power means more troops to beat, so more points. Players who've gone quiet may not be defending.
    targets: [...beatable].sort((a, b) => b.power - a.power).slice(0, take),
    // Among those stronger, the ones who've been fighting lately are the likeliest to come for you.
    danger: [...danger].sort((a, b) => (b.killsWeek ?? 0) * 1e6 + b.score - ((a.killsWeek ?? 0) * 1e6 + a.score)).slice(0, take),
  };
}

/** Players whose power flatters them: they rank far higher by power than by what they'd bring to a fight. */
export function softTargets<T extends Foe>(foes: T[], top = 200, drop = 80): (T & { byPower: number; byScore: number })[] {
  const place = (key: "power" | "score") => new Map([...foes].sort((a, b) => b[key] - a[key]).map((f, i) => [f.uid, i + 1]));
  const p = place("power"), s = place("score");
  return foes.map((f) => ({ ...f, byPower: p.get(f.uid)!, byScore: s.get(f.uid)! }))
    .filter((f) => f.byPower <= top && f.byScore - f.byPower >= drop).sort((a, b) => a.byPower - b.byPower);
}

export type Report<T> = { aid: number; abbr: string; name: string | null; members: number; fighters: T[]; active: number | null; fought: number; tc: number | null; soft: number; killsWeek: number };
/** One line of scouting per enemy alliance. `strong` is the score of a serious fighter, `fought` the week's kills that count. */
export function reports<T extends Foe>(sides: { aid: number; abbr: string; name: string | null; ours: boolean }[], foes: T[], fought: number): Report<T>[] {
  const soft = new Set(softTargets(foes).map((f) => f.uid));
  return sides.filter((s) => !s.ours).flatMap((s) => {
    const m = foes.filter((f) => f.aid === s.aid).sort((a, b) => b.score - a.score);
    if (!m.length) return [];
    const known = m.filter((f) => f.quiet != null), tcs = m.flatMap((f) => f.tc ?? []).sort((a, b) => b - a);
    return [{
      aid: s.aid, abbr: s.abbr, name: s.name, members: m.length, fighters: m.slice(0, 5), active: known.length >= m.length / 2 ? known.filter((f) => !f.quiet).length / known.length : null,
      fought: m.filter((f) => (f.killsWeek ?? 0) >= fought).length, tc: tcs[Math.floor(tcs.length / 2)] ?? null, soft: m.filter((f) => soft.has(f.uid)).length,
      killsWeek: m.reduce((a, f) => a + (f.killsWeek ?? 0), 0),
    }];
  });
}
