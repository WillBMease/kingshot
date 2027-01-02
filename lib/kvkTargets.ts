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

/**
 * How the game counts Town Centers past 30. The tracker's levels go up by one for every Truegold step (35 = TG1,
 * 40 = TG2), and no guide says whether the three-level rule uses those or counts each TG as one level.
 */
export type TgCount = "steps" | "levels";
const counted = (tc: number, tg: TgCount) => (tg === "steps" || tc <= 30 ? tc : 30 + Math.floor((tc - 30) / 5));
/** A Town Center level the way the game writes it: 28, 30-2, TG1, TG2-3. */
export function tcLabel(tc: number | null): string {
  if (tc == null) return "–";
  if (tc <= 30) return `TC${tc}`;
  const tg = Math.floor((tc - 30) / 5), step = (tc - 30) % 5;
  return `${tg ? `TG${tg}` : "TC30"}${step ? `-${step}` : ""}`;
}

export type Leader = { uid: number; name: string; tc: number | null; score: number };
type Mark = { tc: number | null; score: number };
/** Less of a lead than this is an even fight, which a few reinforcements would decide. */
const EDGE = 1.05;
/** good: a safe win. close: ahead, but not by much. strong: even, or they're ahead. none: no points for this leader. */
export type Grade = "good" | "close" | "strong" | "none";

export function grade(leader: Mark, city: Mark, tg: TgCount): Grade {
  if (leader.tc == null || city.tc == null || Math.abs(counted(leader.tc, tg) - counted(city.tc, tg)) > TC_RANGE) return "none";
  return leader.score >= city.score * SAFE ? "good" : leader.score >= city.score * EDGE ? "close" : "strong";
}

/** The best any of these leaders could do against a city, and who's ahead of it, strongest first. */
export function bestGrade<L extends Mark>(leaders: L[], city: Mark, tg: TgCount): { grade: Grade; leaders: L[] } {
  const near = leaders.filter((l) => grade(l, city, tg) !== "none").sort((a, b) => b.score - a.score);
  return near.length ? { grade: grade(near[0], city, tg), leaders: near.filter((l) => l.score >= city.score * EDGE) } : { grade: "none", leaders: [] };
}

/** Battle points for each troop beaten, by tier (community guides; Truegold troops count as tier 10). */
const TROOP_POINTS = [0, 1, 1, 2, 3, 4, 5, 7, 9, 11, 13];
/** What a city could be worth, for ranking targets: its power, scaled down when its best troops score less. */
export const worth = (c: { power: number; troopScore: number }) =>
  c.power * (TROOP_POINTS[Math.min(10, Math.max(0, Math.floor(c.troopScore)))] || 7) / 13;
