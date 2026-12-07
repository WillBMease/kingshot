// Per-member participation scorecard for officers: growth, event placements and KvK prep points.
import { getDashboard, type Insight } from "./stats.ts";
import { eventScores, getKvk, listEvents, type EventMeta, type KvkPhase } from "./events.ts";
import { fmt } from "./format.ts";

const EVENT_COLUMNS = 4;

export type ParticipationRow = {
  uid: number; name: string; avatar: string | null; rank: number | null; power: number | null;
  d7: number | null; pct7: number | null; flatDays: number | null; isNew: boolean;
  events: ({ rank: number; score: number | null } | null)[]; // aligned with Participation.events
  eventsPlaced: number;
  kvk: ({ rank: number | null; score: number | null } | null)[]; // aligned with Participation.kvkPhases
  kvkDaysScored: number | null; // finished prep days with points on the board (null = no KvK data)
  flags: { tone: "bad" | "warn" | "info"; text: string }[];
};

export type Participation = {
  tag: string; name: string | null; takenAt: string; historyDays: number;
  events: EventMeta[];          // most recent first, up to EVENT_COLUMNS
  eventCount: number;          // all stored events
  kvk: { season: number; opponent: number | null; stage: string | null } | null;
  kvkPhases: KvkPhase[];
  finishedDays: number;
  rows: ParticipationRow[];
  insights: Insight[];
};

export async function getParticipation(tag: string): Promise<Participation | null> {
  const d = await getDashboard(tag);
  if (!d) return null;
  const [allEvents, kvk] = await Promise.all([listEvents(), getKvk()]);
  const events = allEvents.slice(0, EVENT_COLUMNS);
  const uids = d.members.map((m) => m.uid);
  const scores = await eventScores(allEvents.map((e) => e.eventId), uids);

  const phases = kvk?.phases ?? [];
  const dayPhases = phases.filter((p) => p.phase !== "overall");
  const finished = dayPhases.filter((p) => p.final);
  const kvkByPhase = new Map(phases.map((p) => [p.phase, new Map((kvk!.players.get(p.phase) ?? []).map((r) => [r.entity, r]))]));

  const rows: ParticipationRow[] = d.members.map((m) => {
    const mine = scores.get(m.uid);
    const kv = phases.map((p) => {
      const r = kvkByPhase.get(p.phase)?.get(m.uid);
      return r ? { rank: r.rank, score: r.score } : null;
    });
    const daysScored = kvk ? finished.filter((p) => kvkByPhase.get(p.phase)?.has(m.uid)).length : null;
    const flags: ParticipationRow["flags"] = [];
    if ((m.flatDays ?? 0) >= 7) flags.push({ tone: "bad", text: `No growth ${m.flatDays}d` });
    else if ((m.flatDays ?? 0) >= 3) flags.push({ tone: "warn", text: `No growth ${m.flatDays}d` });
    if (finished.length && daysScored === 0) flags.push({ tone: "warn", text: "Not on any prep-day board" });
    if (m.isNew) flags.push({ tone: "info", text: "New this week" });
    return {
      uid: m.uid, name: m.name, avatar: m.avatar, rank: m.rank, power: m.power,
      d7: m.d7, pct7: m.pct7, flatDays: m.flatDays, isNew: m.isNew,
      events: events.map((e) => mine?.get(e.eventId) ?? null),
      eventsPlaced: mine?.size ?? 0,
      kvk: kv, kvkDaysScored: daysScored, flags,
    };
  });

  return {
    tag: d.tag, name: d.name, takenAt: d.takenAt, historyDays: d.historyDays,
    events, eventCount: allEvents.length,
    kvk: kvk ? { season: kvk.season, opponent: kvk.opponent, stage: kvk.stage } : null,
    kvkPhases: phases, finishedDays: finished.length,
    rows, insights: insights(rows, events, finished.length),
  };
}

function insights(rows: ParticipationRow[], events: EventMeta[], finishedDays: number): Insight[] {
  const out: Insight[] = [];
  const last = events[0];
  if (last) {
    const placed = rows.map((r) => ({ r, s: r.events[0] })).filter((x) => x.s).sort((a, b) => a.s!.rank - b.s!.rank);
    out.push({
      tone: "good",
      title: `${placed.length} member${placed.length === 1 ? "" : "s"} placed in ${last.short}'s top ${last.rowCount}`,
      detail: last.cutoff ? `The board's last place scored ${fmt(last.cutoff)}. Unlisted members scored less, not necessarily zero.` : undefined,
      members: placed.slice(0, 6).map((x) => ({ uid: x.r.uid, name: x.r.name, avatar: x.r.avatar, note: `#${x.s!.rank} · ${fmt(x.s!.score)}` })),
    });
  }
  if (finishedDays) {
    const missing = rows.filter((r) => r.kvkDaysScored === 0).sort((a, b) => (b.power ?? 0) - (a.power ?? 0));
    if (missing.length)
      out.push({
        tone: "warn", title: `${missing.length} member${missing.length === 1 ? " isn't" : "s aren't"} on any finished prep-day board`,
        detail: "Biggest accounts first. The in-game board only lists the top 100 across both kingdoms.",
        members: missing.slice(0, 8).map((r) => ({ uid: r.uid, name: r.name, avatar: r.avatar, note: fmt(r.power) })),
      });
  }
  const flat = rows.filter((r) => (r.flatDays ?? 0) >= 7).sort((a, b) => (b.flatDays ?? 0) - (a.flatDays ?? 0));
  if (flat.length)
    out.push({
      tone: "bad", title: `${flat.length} member${flat.length === 1 ? " hasn't" : "s haven't"} grown in 7+ days`,
      members: flat.slice(0, 8).map((r) => ({ uid: r.uid, name: r.name, avatar: r.avatar, note: `${r.flatDays}d` })),
    });
  return out;
}
