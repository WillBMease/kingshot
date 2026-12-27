// Turning "what does it take to win?" into goals for each alliance and member: the score last season's newest
// winners finished on, shared out by power. Pure functions.
import { fmt } from "./format.ts";

export type Goal = { week: number; days: number[] };
export type Goals = {
  kingdom: Goal;
  perPower: number;                              // points per point of power over the week
  alliances: (Goal & { aid: number; abbr: string; name: string | null; tag: string | null; members: number; each: number })[];
};

/** `power`: our top 100 alliances together, so alliances we don't track still carry their share. `shares`: each day's part of a kingdom's points. */
export function goals(target: number, power: number, shares: number[], alliances: { aid: number; abbr: string; name: string | null; tag: string | null; power: number; members: number }[]): Goals | null {
  const sum = shares.reduce((a, b) => a + b, 0);
  if (!(target > 0) || !(power > 0) || shares.length !== 5 || !(sum > 0)) return null;
  const goal = (week: number): Goal => ({ week, days: shares.map((s) => (week * s) / sum) });
  return {
    kingdom: goal(target), perPower: target / power,
    alliances: alliances.map((a) => { const week = (target * a.power) / power; return { ...goal(week), aid: a.aid, abbr: a.abbr, name: a.name, tag: a.tag, members: a.members, each: week / Math.max(1, a.members) }; }),
  };
}

/** Round to two significant figures: these are aims, not measurements. */
export const aim = (n: number) => { if (!(n > 0)) return 0; const p = 10 ** (Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; };
/** "39M", "1.1B". */
export const aimText = (n: number) => fmt(aim(n)).replace(/\.(\d*?)0+(?=[KMB]$)/, (_, d: string) => (d ? `.${d}` : ""));
