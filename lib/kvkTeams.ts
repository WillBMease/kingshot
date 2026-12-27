// Comparing rally line-ups, and what changes if a kingdom gathers its best players in one alliance for the
// battle, as the guides suggest. Pure functions.

/** What a rally line-up is judged on, matching the default KvK plan: 4 leaders, then 60 joiners. */
export const LEADERS = 4, JOINERS = 60, SEATS = LEADERS + JOINERS;
export const ALLIANCE_SIZE = 100;

type Scored = { score: number };
export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const ranked = (m: Scored[]) => m.map((x) => x.score).sort((a, b) => b - a);

/** Average score of the strongest few (rally leaders) and of those behind them (joiners). */
export function lineup(members: Scored[]): { leaders: number; joiners: number } {
  const s = ranked(members);
  return { leaders: mean(s.slice(0, LEADERS)), joiners: mean(s.slice(LEADERS, SEATS)) };
}

/** Both sides lined up by strength: in how many of the first 64 places `a` is stronger. */
export function ahead(a: Scored[], b: Scored[]): { ahead: number; of: number } {
  const x = ranked(a), y = ranked(b), of = Math.min(SEATS, x.length, y.length);
  return { ahead: x.slice(0, of).filter((s, i) => s > y[i]).length, of };
}

export type TeamPlayer = Scored & { uid: number; name: string; avatar: string | null; aid: number; abbr: string; ours: boolean; power: number; tc: number | null; quiet: boolean | null; troop: string; killsWeek: number | null };
export type TeamOption = { key: string; label: string; leaders: number; joiners: number; moves: number; against: { ahead: number; of: number }[] };
export type Teams = {
  ours: TeamOption[]; theirs: { key: string; label: string; leaders: number; joiners: number }[];
  bring: (TeamPlayer & { rank: number })[]; // from our other alliances, who would make the home alliance's first 64
  spare: TeamPlayer[];                       // who could swap out for them: quiet members first, then the weakest
  second: { label: string; leaders: number; joiners: number } | null; // what's left for a second team once `bring` has moved
};

/**
 * Ways each side could line up on battle day. A joint alliance holds 100, so "together" means the best 100 of
 * those involved. `quiet` players (no sign of life for three days) aren't counted on our side: we'd have to reach them.
 */
export function teamOptions(list: TeamPlayer[], home: number): Teams | null {
  const totals = new Map<number, { aid: number; abbr: string; ours: boolean; power: number }>();
  for (const f of list) {
    const t = totals.get(f.aid) ?? { aid: f.aid, abbr: f.abbr, ours: f.ours, power: 0 };
    t.power += f.power;
    totals.set(f.aid, t);
  }
  const top = (ours: boolean) => [...totals.values()].filter((t) => t.ours === ours && t.aid !== home).sort((a, b) => b.power - a.power);
  const us = list.filter((f) => f.ours && !f.quiet), them = list.filter((f) => !f.ours);
  const [b1, b2] = top(true), [e1, e2] = top(false), own = us.filter((f) => f.aid === home);
  if (!own.length || !b1 || !b2 || !e1 || !e2) return null;
  const best = (xs: TeamPlayer[]) => [...xs].sort((a, b) => b.score - a.score).slice(0, ALLIANCE_SIZE);
  const from = (xs: TeamPlayer[], ...aids: number[]) => best(xs.filter((f) => aids.includes(f.aid)));
  const tag = own[0].abbr;

  const theirs = [
    { key: "one", label: `[${e1.abbr}] alone`, team: from(them, e1.aid) },
    { key: "two", label: `[${e1.abbr}] + [${e2.abbr}]`, team: from(them, e1.aid, e2.aid) },
    { key: "all", label: "Their best 100", team: best(them) },
  ];
  const cut = own.map((f) => f.score).sort((a, b) => b - a)[Math.min(SEATS, own.length) - 1];
  const bring = us.filter((f) => f.aid !== home && f.score > cut).sort((a, b) => b.score - a.score).slice(0, SEATS)
    .filter((f, i) => i + own.filter((o) => o.score > f.score).length < SEATS)
    .map((f) => ({ ...f, rank: own.filter((o) => o.score > f.score).length + 1 }));
  const moved = new Set(bring.map((f) => f.uid));
  const options = [
    { key: "home", label: `[${tag}] as it is`, team: from(us, home) },
    { key: "second", label: `[${b1.abbr}] + [${b2.abbr}]`, team: from(us, b1.aid, b2.aid) },
    { key: "joined", label: `[${tag}] + the best of our others`, team: best([...own, ...bring]) },
  ];
  const left = us.filter((f) => !moved.has(f.uid) && (f.aid === b1.aid || f.aid === b2.aid));
  return {
    theirs: theirs.map(({ team, ...t }) => ({ ...t, ...lineup(team) })),
    ours: options.map(({ team, ...t }) => ({
      ...t, ...lineup(team), against: theirs.map((e) => ahead(team, e.team)),
      moves: t.key === "home" ? 0 : t.key === "joined" ? bring.length : team.filter((f) => f.aid === b2.aid).length,
    })),
    bring,
    spare: list.filter((f) => f.aid === home).sort((a, b) => Number(!!b.quiet) - Number(!!a.quiet) || a.score - b.score).slice(0, bring.length),
    second: left.length ? { label: `[${b1.abbr}] + [${b2.abbr}] without them`, ...lineup(left) } : null,
  };
}
