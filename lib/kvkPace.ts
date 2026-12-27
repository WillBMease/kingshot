// How the preparation score is moving: who's gaining, and what it takes to catch up before it ends.
// Built from the readings scripts/kvk.ts keeps about every hour. Pure functions.
const HOUR = 3_600_000;

export type Reading = { at: number; ours: number; theirs: number; alliances: { aid: number; kid: number | null; tag: string | null; score: number }[] };
export type Pace = {
  at: number; ours: number; theirs: number;
  recent: { hours: number; ours: number; theirs: number } | null; // points per hour over about the last RECENT hours
  day: { hours: number; ours: number; theirs: number } | null;    // the same over about a day
  hoursLeft: number;
  catchUp: number | null;   // extra points an hour, on top of matching the other side, for whoever's behind
  ahead: "us" | "them" | null;
  closing: boolean | null;  // the side behind is scoring faster right now
  burst: { at: number; hours: number; points: number; ours: boolean } | null; // the biggest jump of the last day by either side
};
const RECENT = 6;

/** Per-hour points since the reading closest to `hours` ago (at least half of that has to have passed). */
function rate(list: Reading[], hours: number) {
  const last = list.at(-1)!, before = list.filter((r) => last.at - r.at >= hours * HOUR * 0.5);
  if (!before.length) return null;
  const from = before.reduce((a, b) => (Math.abs(last.at - b.at - hours * HOUR) < Math.abs(last.at - a.at - hours * HOUR) ? b : a));
  const h = (last.at - from.at) / HOUR;
  return { hours: h, ours: (last.ours - from.ours) / h, theirs: (last.theirs - from.theirs) / h };
}

/** `start` counts as a reading of zero; `end` is when preparation points stop. */
export function pace(readings: Reading[], start: number, end: number): Pace | null {
  const list = [{ at: start, ours: 0, theirs: 0, alliances: [] }, ...readings.filter((r) => r.at > start && r.at <= end + 6 * HOUR).sort((a, b) => a.at - b.at)];
  if (list.length < 2) return null;
  const last = list.at(-1)!, gap = last.ours - last.theirs, hoursLeft = Math.max(0, (end - last.at) / HOUR), recent = rate(list, RECENT);
  const ahead = gap > 0 ? "us" : gap < 0 ? "them" : null;
  let burst: Pace["burst"] = null;
  for (let i = 1; i < list.length; i++) {
    if (last.at - list[i].at > 24 * HOUR) continue;
    const hours = (list[i].at - list[i - 1].at) / HOUR;
    if (hours > 3) continue; // too long between readings to call it a burst
    for (const [ours, points] of [[true, list[i].ours - list[i - 1].ours], [false, list[i].theirs - list[i - 1].theirs]] as const)
      if (!burst || points > burst.points) burst = { at: list[i].at, hours, points, ours };
  }
  return {
    at: last.at, ours: last.ours, theirs: last.theirs, recent, day: last.at - start >= 18 * HOUR ? rate(list, 24) : null, hoursLeft,
    catchUp: gap && hoursLeft > 0.5 ? Math.abs(gap) / hoursLeft : null, ahead,
    closing: ahead && recent ? (ahead === "us" ? recent.theirs > recent.ours : recent.ours > recent.theirs) : null,
    burst,
  };
}

export type AllianceEffort = { aid: number; tag: string; score: number; share: number; fair: number; each: number; day: number | null; aim: number | null };
/** Our alliances' points beside the share their power would predict: 1.2 = a fifth more than its size suggests. */
export function effort(readings: Reading[], kid: number, sides: { aid: number; abbr: string; power: number; members: number }[], perPower: number | null, elapsed: number): AllianceEffort[] {
  const list = [...readings].sort((a, b) => a.at - b.at), last = list.at(-1);
  if (!last) return [];
  const before = list.filter((r) => last.at - r.at >= 18 * HOUR).at(-1);
  const rows = last.alliances.filter((a) => a.kid === kid).flatMap((a) => { const s = sides.find((x) => x.aid === a.aid); return s && s.power > 0 ? [{ a, s }] : []; });
  const points = rows.reduce((t, r) => t + r.a.score, 0), power = rows.reduce((t, r) => t + r.s.power, 0);
  if (!points || !power) return [];
  return rows.map(({ a, s }) => {
    const old = before?.alliances.find((x) => x.aid === a.aid)?.score;
    return {
      aid: a.aid, tag: s.abbr, score: a.score, share: a.score / points, fair: (a.score / points) / (s.power / power), each: a.score / Math.max(1, s.members),
      day: old != null ? a.score - old : null, aim: perPower != null ? perPower * s.power * elapsed : null,
    };
  }).sort((a, b) => b.score - a.score);
}

/** How much of the week's points a typical kingdom has by now, from last season's share per day. */
export function elapsedShare(now: number, start: number, end: number, shares: number[]): number {
  const total = shares.reduce((a, b) => a + b, 0) || 1;
  return shares.reduce((sum, s, i) => {
    const from = start + i * 24 * HOUR, to = i === shares.length - 1 ? end : from + 24 * HOUR;
    return sum + (s / total) * Math.max(0, Math.min(1, (now - from) / (to - from)));
  }, 0);
}
