// Longer views of one alliance's stored rosters: a day-by-day change log, growth over time, and activity
// patterns. Works for our tracked alliances and for the other top-100 alliances alike.
import { db, type MemberRow } from "./db.ts";
import type { AllianceRef } from "./alliance-ref.ts";
import { NO_ALLIANCE } from "./config.ts";
import { dayKey } from "./days.ts";
import { avatarSrc, fmt } from "./format.ts";
import {
  dailySnapshots, dailyWatchSnapshots, membersBySnapshot, presence, pulseOf, watchMembersBySnapshot, whereOf,
  type Presence, type PulsePoint,
} from "./stats.ts";

const DAY = 86_400_000;
const t = (iso: string) => new Date(iso).getTime();

type DaySnap = { id: number; taken_at: string; day: string; abbr: string | null; name: string | null; power: number | null; count: number | null };
type Rosters = {
  snaps: DaySnap[]; // last roster of each tracking day, oldest first
  members: Map<number, Map<number, MemberRow>>; // snapshot id → uid → row
  isHere: (p: Presence) => boolean;
};

async function rosters(ref: AllianceRef): Promise<Rosters> {
  if (ref.kind === "tracked") {
    const s = await dailySnapshots(ref.tag);
    const snaps = s.map((x) => ({ id: x.id, taken_at: x.taken_at, day: dayKey(x.taken_at), abbr: x.abbr, name: x.alliance_name, power: x.alliance_power, count: x.member_count }));
    return { snaps, members: await membersBySnapshot(snaps.map((x) => x.id)), isHere: (p) => p.tag === ref.tag };
  }
  const w = await dailyWatchSnapshots(ref.aid);
  const snaps = w.map((x) => ({ id: x.id, taken_at: x.taken_at, day: dayKey(x.taken_at), abbr: x.abbr, name: x.name, power: x.power, count: x.member_count }));
  return { snaps, members: await watchMembersBySnapshot(snaps.map((x) => x.id)), isHere: (p) => !p.tag && p.aid === ref.aid };
}

// ---------------------------------------------------------------- change log

export const CHANGE_TYPES = ["roster", "name", "rank", "tc", "alliance"] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];
export const CHANGE_LABEL: Record<ChangeType, string> = {
  roster: "Joins & leaves", name: "Name changes", rank: "Rank changes", tc: "Town Center", alliance: "Alliance tag & name",
};

export type ChangeEvent = {
  type: ChangeType;
  kind: "joined" | "returned" | "left" | "name" | "promoted" | "demoted" | "tc" | "alliance";
  uid: number | null; // null for alliance-level events
  name: string;
  avatar: string | null;
  note: string;
};
export type ChangeDay = { day: string; since: string; events: ChangeEvent[] };
export type ChangeLog = { days: ChangeDay[]; firstDay: string | null; totals: Record<ChangeType, number> };

const label = (where: string | null) => (where == null ? null : /^[A-Za-z0-9]{2,5}$/.test(where) ? `[${where}]` : where);

/** Everything that changed between each tracking day and the one before it, newest day first. */
export async function getChanges(ref: AllianceRef): Promise<ChangeLog> {
  const { snaps, members, isHere } = await rosters(ref);
  const totals = Object.fromEntries(CHANGE_TYPES.map((k) => [k, 0])) as Record<ChangeType, number>;
  if (snaps.length < 2) return { days: [], firstDay: snaps[0]?.day ?? null, totals };
  const uids = [...new Set([...members.values()].flatMap((m) => [...m.keys()]))];
  const P = await presence(uids);
  const seenBefore = new Set<number>(members.get(snaps[0].id)?.keys() ?? []);
  const days: ChangeDay[] = [];

  for (let i = 1; i < snaps.length; i++) {
    const a = snaps[i - 1], b = snaps[i];
    const before = members.get(a.id) ?? new Map<number, MemberRow>(), now = members.get(b.id) ?? new Map<number, MemberRow>();
    const events: ChangeEvent[] = [];
    const ev = (type: ChangeType, kind: ChangeEvent["kind"], m: MemberRow, note: string) =>
      events.push({ type, kind, uid: m.uid, name: m.nick_name ?? String(m.uid), avatar: avatarSrc(m.avatar_url), note });

    if (a.abbr !== b.abbr || a.name !== b.name)
      events.push({ type: "alliance", kind: "alliance", uid: null, name: `[${b.abbr ?? "?"}] ${b.name ?? ""}`.trim(), avatar: null,
        note: `was [${a.abbr ?? "?"}] ${a.name ?? ""}`.trim() });

    for (const m of now.values()) {
      const old = before.get(m.uid);
      if (!old) {
        if (seenBefore.has(m.uid)) { ev("roster", "returned", m, "came back"); continue; }
        const from = whereOf(P.by.get(m.uid)?.get(a.day));
        ev("roster", "joined", m, from && from !== NO_ALLIANCE ? `from ${label(from)}` : `joined, ${fmt(m.power)}`);
        continue;
      }
      if (old.nick_name && m.nick_name && old.nick_name !== m.nick_name) ev("name", "name", m, `was ${old.nick_name}`);
      if (old.alliance_rank != null && m.alliance_rank != null && old.alliance_rank !== m.alliance_rank)
        ev("rank", m.alliance_rank > old.alliance_rank ? "promoted" : "demoted", m, `R${old.alliance_rank} → R${m.alliance_rank}`);
      if (old.town_center_level != null && m.town_center_level != null && m.town_center_level > old.town_center_level)
        ev("tc", "tc", m, `TC${old.town_center_level} → TC${m.town_center_level}`);
    }
    for (const m of before.values()) {
      if (now.has(m.uid)) continue;
      // Where they turned up next: the first sighting from this day on that isn't here.
      const next = [...(P.by.get(m.uid)?.entries() ?? [])].filter(([d, p]) => d >= b.day && !isHere(p)).sort(([x], [y]) => x.localeCompare(y))[0]?.[1];
      const to = whereOf(next);
      ev("roster", "left", m, next?.tag ? `moved to [${next.tag}]` : to === NO_ALLIANCE ? "left, no alliance" : to ? `now in ${label(to)}` : "left");
    }
    for (const uid of now.keys()) seenBefore.add(uid);

    const order: ChangeEvent["kind"][] = ["alliance", "joined", "returned", "left", "promoted", "demoted", "tc", "name"];
    events.sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) || x.name.localeCompare(y.name));
    for (const e of events) totals[e.type]++;
    if (events.length) days.push({ day: b.day, since: a.day, events });
  }
  return { days: days.reverse(), firstDay: snaps[0].day, totals };
}

// ---------------------------------------------------------------- growth over time

export type GrowthDay = { date: string; power: number | null; count: number | null; median: number | null };
export type Gainer = { uid: number; name: string; avatar: string | null; gain: number; pct: number | null };
export type GrowthWindow = { from: string; to: string; gainers: Gainer[]; grew: number; of: number };
export type TcSample = { date: string; counts: Record<string, number>; total: number };
export type GrowthHistory = { days: GrowthDay[]; windows: GrowthWindow[]; tc: TcSample[]; tcLevels: number[] };

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Daily totals, week-by-week gainers and the Town Center mix over time. */
export async function getGrowthHistory(ref: AllianceRef): Promise<GrowthHistory> {
  const { snaps, members } = await rosters(ref);
  const days: GrowthDay[] = snaps.map((s) => {
    const powers = [...(members.get(s.id)?.values() ?? [])].map((m) => m.power ?? 0);
    return { date: s.day, power: s.power, count: s.count, median: median(powers) };
  });

  // Week marks: the latest roster, then the closest roster at least 7, 14, … days earlier.
  const marks: DaySnap[] = [];
  if (snaps.length) {
    marks.push(snaps.at(-1)!);
    for (;;) {
      const cutoff = t(marks.at(-1)!.taken_at) - 7 * DAY + DAY / 2;
      const prev = [...snaps].reverse().find((s) => t(s.taken_at) <= cutoff);
      if (!prev) break;
      marks.push(prev);
    }
    // Less than a full week before the oldest mark: compare against the first roster too.
    if (marks.at(-1)!.id !== snaps[0].id) marks.push(snaps[0]);
  }

  const windows: GrowthWindow[] = [];
  for (let i = 0; i + 1 < marks.length; i++) {
    const end = members.get(marks[i].id), start = members.get(marks[i + 1].id);
    if (!end || !start) continue;
    const both = [...end.values()].filter((m) => start.has(m.uid) && m.power != null && start.get(m.uid)!.power != null);
    const gains = both.map((m) => {
      const was = start.get(m.uid)!.power!;
      return { uid: m.uid, name: m.nick_name ?? String(m.uid), avatar: avatarSrc(m.avatar_url), gain: m.power! - was, pct: was ? ((m.power! - was) / was) * 100 : null };
    });
    windows.push({
      from: marks[i + 1].day, to: marks[i].day, grew: gains.filter((g) => g.gain > 0).length, of: gains.length,
      gainers: gains.sort((a, b) => b.gain - a.gain).slice(0, 5),
    });
  }

  const tc: TcSample[] = marks.slice(0, 13).map((s) => {
    const counts: Record<string, number> = {};
    let total = 0;
    for (const m of members.get(s.id)?.values() ?? []) {
      if (m.town_center_level == null) continue;
      counts[m.town_center_level] = (counts[m.town_center_level] ?? 0) + 1;
      total++;
    }
    return { date: s.day, counts, total };
  });
  const tcLevels = [...new Set(tc.flatMap((x) => Object.keys(x.counts).map(Number)))].sort((a, b) => b - a);
  return { days, windows, tc, tcLevels };
}

// ---------------------------------------------------------------- activity over time

export type DailyActive = { date: string; changed: number; of: number };
export type ActivityHistory = { pulse: PulsePoint[]; daily: DailyActive[]; hourlyDays: number };

const PULSE_DAYS = 14; // hourly rosters are kept this long before being thinned to one a day

/** Hourly pulse over the last two weeks, and how many members' power changed each day over all history. */
export async function getActivityHistory(ref: AllianceRef): Promise<ActivityHistory> {
  const { snaps, members } = await rosters(ref);
  const daily: DailyActive[] = [];
  for (let i = 1; i < snaps.length; i++) {
    const a = members.get(snaps[i - 1].id), b = members.get(snaps[i].id);
    if (!a || !b) continue;
    let changed = 0, of = 0;
    for (const m of b.values()) {
      const old = a.get(m.uid);
      if (!old) continue;
      of++;
      if (old.power !== m.power) changed++;
    }
    if (of) daily.push({ date: snaps[i].day, changed, of });
  }

  const since = new Date(Date.now() - PULSE_DAYS * DAY).toISOString();
  const pool = await db();
  const { rows } = ref.kind === "tracked"
    ? await pool.query<{ uid: number; taken_at: string; power: number | null }>(
      `SELECT m.uid, s.taken_at, m.power FROM roster.member_snapshots m JOIN roster.snapshots s ON s.id = m.snapshot_id
       WHERE s.tag = $1 AND s.taken_at >= $2`, [ref.tag, since])
    : await pool.query<{ uid: number; taken_at: string; power: number | null }>(
      `SELECT m.uid, s.taken_at, m.power FROM roster.watch_members m JOIN roster.watch_snapshots s ON s.id = m.snapshot_id
       WHERE s.aid = $1 AND s.taken_at >= $2 AND s.kind = 'hourly'`, [ref.aid, since]);
  const { pulse } = pulseOf(rows);
  const hourlyDays = pulse.length ? (t(pulse.at(-1)!.at) - t(pulse[0].at)) / DAY : 0;
  return { pulse, daily, hourlyDays };
}
