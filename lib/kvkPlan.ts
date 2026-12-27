// The KvK plan: which rallies we run, who leads each, who joins whom, and when each leader has to
// start so the rallies land together. Pure functions, shared by the planner page and the save action.

export const JOBS = {
  attack: { label: "Castle attack", heroes: ["Chenko", "Amadeus", "Yeonwoo"], troops: "50% infantry, 20% cavalry, 30% archers" },
  garrison: { label: "Castle garrison", heroes: ["Saul", "Gordon", "Howard"], troops: "60% infantry, 20% cavalry, 20% archers" },
  turret: { label: "Turret", heroes: ["Chenko", "Amadeus", "Yeonwoo"], troops: "50% infantry, 20% cavalry, 30% archers" },
} as const;
export type Job = keyof typeof JOBS;

export type PlanMember = {
  uid: number; name: string; avatar: string | null; power: number | null; troop: string;
  score: number | null; // lib/fightScore.ts, against the alliance
  killsRank: number | null; bear: number | null;
  heroes: string[];     // arena defense lineup: the only heroes the game shows others
};
/** `march`: the leader's travel time to the target in seconds, read in the game on the day. */
export type Team = { job: Job; leader: number | null; march: number | null; joiners: number[] };
/** `size`: joiners per rally. `out`: members who can't make it. Everyone not named is in reserve. */
export type Plan = { teams: Team[]; size: number; out: number[]; note: string };

export const MAX_TEAMS = 8, MAX_SIZE = 50, MAX_NOTE = 1000, MAX_MARCH = 3600;
/** Two castle attacks (to land together), one garrison and a turret. */
export const emptyPlan = (): Plan => ({
  teams: (["attack", "attack", "garrison", "turret"] as const).map((job) => ({ job, leader: null, march: null, joiners: [] })),
  size: 15, out: [], note: "",
});

const placed = (p: Plan) => new Set([...p.out, ...p.teams.flatMap((t) => (t.leader != null ? [t.leader, ...t.joiners] : t.joiners))]);
const byStrength = (a: PlanMember, b: PlanMember) => (b.score ?? -1) - (a.score ?? -1) || (b.power ?? 0) - (a.power ?? 0) || a.uid - b.uid;

/** Members in no rally and not marked as out, strongest first. */
export function reserve(p: Plan, members: PlanMember[]): PlanMember[] {
  const used = placed(p);
  return members.filter((m) => !used.has(m.uid)).sort(byStrength);
}

/**
 * Fill every empty place. A rally without a leader gets the strongest member who isn't leading one, even
 * if they were joining another; nobody else moves. The rest are dealt out strongest first to the rally
 * with the fewest joiners (the weaker one on a tie), so rallies end up even.
 */
export function fill(p: Plan, members: PlanMember[]): Plan {
  const score = new Map(members.map((m) => [m.uid, m.score ?? 0]));
  const teams = p.teams.map((t) => ({ ...t, joiners: [...t.joiners] }));
  const taken = new Set([...p.out, ...teams.flatMap((t) => t.leader ?? [])]);
  const lead = members.filter((m) => !taken.has(m.uid)).sort(byStrength);
  for (const t of teams) {
    if (t.leader != null) continue;
    const m = lead.shift();
    if (!m) break;
    for (const x of teams) x.joiners = x.joiners.filter((u) => u !== m.uid);
    t.leader = m.uid;
  }
  const free = reserve({ ...p, teams }, members);
  const total = teams.map((t) => [t.leader, ...t.joiners].reduce<number>((a, u) => a + (u == null ? 0 : score.get(u) ?? 0), 0));
  for (const m of free) {
    let best = -1;
    teams.forEach((t, i) => {
      if (t.leader == null || t.joiners.length >= p.size) return;
      const b = teams[best];
      if (!b || t.joiners.length < b.joiners.length || (t.joiners.length === b.joiners.length && total[i] < total[best])) best = i;
    });
    if (best < 0) break;
    teams[best].joiners.push(m.uid);
    total[best] += score.get(m.uid) ?? 0;
  }
  return { ...p, teams };
}

/** Take a member out of wherever they are and put them in rally `to`, in reserve, or out. */
export function place(p: Plan, uid: number, to: number | "reserve" | "out"): Plan {
  return {
    ...p,
    out: to === "out" ? [...p.out.filter((u) => u !== uid), uid] : p.out.filter((u) => u !== uid),
    teams: p.teams.map((t, i) => {
      const joiners = t.joiners.filter((u) => u !== uid);
      return { ...t, ...(t.leader === uid ? { leader: null, march: null } : null), joiners: i === to ? [...joiners, uid] : joiners };
    }),
  };
}

/** Make someone the leader of rally `i`. Whoever led it takes the place the new leader leaves. */
export function setLeader(p: Plan, i: number, uid: number): Plan {
  const old = p.teams[i]?.leader ?? null;
  if (!p.teams[i] || old === uid) return p;
  const from = p.teams.findIndex((t) => t.leader === uid), joined = p.teams.findIndex((t) => t.joiners.includes(uid));
  const next = place(p, uid, "reserve");
  const teams = next.teams.map((t) => ({ ...t }));
  if (old != null && from >= 0) teams[from].leader = old; // two leaders swap
  if (old != null && from < 0) {
    const spot = joined >= 0 ? joined : i, at = joined >= 0 ? p.teams[joined].joiners.indexOf(uid) : 0;
    teams[spot].joiners = teams[spot].joiners.toSpliced(at, 0, old);
  }
  Object.assign(teams[i], { leader: uid, march: null });
  return { ...next, teams };
}

/** The plan without members who have left the alliance, and who they were. */
export function withoutGone(p: Plan, here: Set<number>): { plan: Plan; gone: number[] } {
  const gone = [...placed(p)].filter((u) => !here.has(u));
  return {
    gone,
    plan: {
      ...p, out: p.out.filter((u) => here.has(u)),
      teams: p.teams.map((t) => ({
        ...t, joiners: t.joiners.filter((u) => here.has(u)), ...(t.leader != null && !here.has(t.leader) ? { leader: null, march: null } : null),
      })),
    },
  };
}

/** A plan from outside (the save action, the database), checked field by field. Null if it isn't one. */
export function parsePlan(raw: unknown): Plan | null {
  const r = raw as Partial<Plan> | null;
  if (!r || typeof r !== "object" || !Array.isArray(r.teams) || !Array.isArray(r.out) || r.teams.length < 1 || r.teams.length > MAX_TEAMS) return null;
  const seen = new Set<number>();
  // Everyone is in one place only: later mentions are dropped.
  const once = (u: unknown): u is number => Number.isSafeInteger(u) && (u as number) > 0 && !seen.has(u as number) && !!seen.add(u as number);
  const teams: Team[] = [];
  for (const t of r.teams as Partial<Team>[]) {
    if (!t || typeof t !== "object" || !Object.hasOwn(JOBS, String(t.job)) || !Array.isArray(t.joiners) || t.joiners.length > 200) return null;
    const leader = once(t.leader) ? t.leader : null;
    const march = leader != null && Number.isInteger(t.march) && t.march! > 0 && t.march! <= MAX_MARCH ? t.march! : null;
    teams.push({ job: t.job!, leader, march, joiners: [] });
  }
  r.teams.forEach((t, i) => { teams[i].joiners = t.joiners.filter(once); });
  return {
    teams, out: r.out.slice(0, 500).filter(once),
    size: Number.isInteger(r.size) ? Math.min(MAX_SIZE, Math.max(1, r.size!)) : emptyPlan().size,
    note: typeof r.note === "string" ? r.note.slice(0, MAX_NOTE) : "",
  };
}

/** "1:12", "01:12", "72" or "72s" → 72. NaN if it isn't a time. */
export function parseMarch(s: string): number {
  const m = /^\s*(?:(\d{1,2}):)?(\d{1,4})\s*s?\s*$/.exec(s);
  if (!m || (m[1] != null && Number(m[2]) > 59)) return NaN;
  const n = Number(m[1] ?? 0) * 60 + Number(m[2]);
  return n > 0 && n <= MAX_MARCH ? n : NaN;
}
export const marchText = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;

export type Launch = { team: number; openAt: number; marchAt: number; landAt: number };
/**
 * When each rally has to be opened: it gathers for `gatherMin` minutes, then marches. The first in the
 * list lands at `landAt` (ms), each next one `gap` seconds later. In the order they have to be opened.
 */
export function launches(teams: { team: number; march: number }[], landAt: number, gatherMin: number, gap: number): Launch[] {
  return teams.map(({ team, march }, i) => {
    const land = landAt + i * gap * 1000, marchAt = land - march * 1000;
    return { team, landAt: land, marchAt, openAt: marchAt - gatherMin * 60_000 };
  }).sort((a, b) => a.openAt - b.openAt || a.team - b.team);
}
/** The earliest landing time that leaves `lead` seconds before the first rally has to be opened. */
export const soonest = (teams: { team: number; march: number }[], now: number, gatherMin: number, gap: number, lead: number) =>
  Math.ceil((now + Math.max(...teams.map((t, i) => t.march - i * gap)) * 1000 + gatherMin * 60_000 + lead * 1000) / 1000) * 1000;

/** The plan as a message to paste in alliance chat or Discord. `only`: just that rally. */
export function planText(p: Plan, members: PlanMember[], tag: string, only?: number): string {
  const name = new Map(members.map((m) => [m.uid, m.name]));
  const names = (u: number[]) => u.map((x) => name.get(x) ?? "?").join(", ");
  const team = (t: Team, i: number) => [
    `${i + 1}. ${JOBS[t.job].label}: ${t.leader != null ? `${name.get(t.leader) ?? "?"} leads` : "no leader yet"}`,
    t.joiners.length ? `Join: ${names(t.joiners)}` : null,
    `First hero: ${JOBS[t.job].heroes.join(", ").replace(/, ([^,]*)$/, " or $1")}. Troops: ${JOBS[t.job].troops}.`,
  ].filter(Boolean).join("\n");
  if (only != null) return team(p.teams[only], only);
  const rest = reserve(p, members);
  return [
    `KvK plan [${tag}]`, ...p.teams.map(team),
    rest.length ? "Everyone else: fill any rally with room." : null, p.note.trim() || null,
  ].filter(Boolean).join("\n\n");
}
