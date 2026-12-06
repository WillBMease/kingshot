// Turn stored snapshots into dashboard, breakdown, insight and member-history views.
import { db, type BoardRow, type MemberRow, type OutsideRow, type SnapshotRow } from "./db.ts";
import { ALLIANCES, findAlliance, NO_ALLIANCE, TRACKED_AIDS } from "./config.ts";
import { dayKey } from "./days.ts";
import { avatarSrc, fmt } from "./format.ts";

const DAY = 86_400_000;
const t = (iso: string) => new Date(iso).getTime();
const day = dayKey;

export type MemberStat = {
  uid: number;
  gid: number | null;
  name: string;
  avatar: string | null;
  rank: number | null;
  rankWas: number | null;
  power: number | null;
  tc: number | null;
  kills: number | null;
  d1: number | null;
  d7: number | null;
  d30: number | null;
  pct7: number | null;
  tc30: number | null;
  k7: number | null;
  flatDays: number | null;
  firstSeen: string | null; // only set if they joined after tracking began
  isNew: boolean; // joined (or came back) after the 7-day baseline
  cameFrom: string | null; // where they were the day before joining: a tag, another alliance's tag, or "no alliance"
  returning: boolean; // they had been in this alliance before
  aka: string[]; // other names they've used since tracking began, most recent first
  renamedFrom: string | null; // previous name, if they changed it since the 7-day baseline
  spark: [string, number | null][]; // daily power over the last 90 tracked days (null = not in alliance)
  growthPct: number | null; // % change from their first to last point in `spark`
  growthDays: number; // days between those two points
};

export type Departed = {
  uid: number; name: string; gid: number | null; avatar: string | null; power: number | null; lastSeen: string;
  nowIn: string | null; // tag of another tracked alliance they're in now
  nowOutside: string | null; // otherwise where the latest lookup found them: an alliance tag or "no alliance"
  powerNow: number | null; // their power in that latest sighting
};
export type BoardStat = {
  rank: number | null; abbr: string | null; name: string | null; score: number | null;
  d7: number | null; rankWas: number | null; ours: boolean; tracked: boolean;
};
export type SeriesPoint = { date: string; power: number | null; count: number | null };

export type BreakdownRow = {
  key: string; label: string; count: number; power: number; share: number;
  avg: number; median: number; growth7: number | null; flat: number;
};
export type Breakdowns = {
  byRank: BreakdownRow[]; byTc: BreakdownRow[]; byBand: BreakdownRow[];
  top5: number; top10: number; top20: number; median: number; mean: number;
};

export type Insight = {
  tone: "good" | "warn" | "bad" | "info";
  title: string;
  detail?: string;
  members?: { uid: number; name: string; note?: string }[];
};

/** A stretch of days the alliance used one in-game tag and name. */
export type AllianceAlias = { abbr: string | null; name: string | null; from: string; to: string };

export type Dashboard = {
  tag: string; aid: number | null; kid: number; name: string | null;
  abbr: string | null; // in-game tag in the latest snapshot (can differ from `tag`, our permanent name)
  aliases: AllianceAlias[]; // every tag/name combination seen, oldest first
  takenAt: string; firstAt: string; historyDays: number; ageHours: number;
  base7: string; base30: string;
  power: number | null; power7: number | null; count: number | null; powerRank: number | null;
  joined7: number; left7: number;
  members: MemberStat[]; left: Departed[]; board: BoardStat[]; series: SeriesPoint[];
  breakdowns: Breakdowns; insights: Insight[];
};

/** Last snapshot of each tracking day for one alliance, so several runs a day don't skew deltas. */
async function dailySnapshots(tag: string): Promise<SnapshotRow[]> {
  const { rows } = await (await db()).query<SnapshotRow>(
    "SELECT * FROM roster.snapshots WHERE tag = $1 ORDER BY taken_at", [tag]);
  const byDay = new Map<string, SnapshotRow>();
  for (const s of rows) byDay.set(day(s.taken_at), s);
  return [...byDay.values()];
}

/** Latest snapshot at least `days` old (12h slack); else the earliest. */
function baseline(snaps: SnapshotRow[], now: number, days: number): SnapshotRow {
  const cutoff = now - days * DAY + DAY / 2;
  let found = snaps[0];
  for (const s of snaps) if (t(s.taken_at) <= cutoff) found = s;
  return found;
}

async function membersBySnapshot(ids: number[]): Promise<Map<number, Map<number, MemberRow>>> {
  const out = new Map<number, Map<number, MemberRow>>();
  if (!ids.length) return out;
  const { rows } = await (await db()).query<MemberRow>(
    "SELECT * FROM roster.member_snapshots WHERE snapshot_id = ANY($1::bigint[])", [ids]);
  for (const r of rows) {
    if (!out.has(r.snapshot_id)) out.set(r.snapshot_id, new Map());
    out.get(r.snapshot_id)!.set(r.uid, r);
  }
  return out;
}

/** Where a member was on one tracking day and what they had. */
export type Presence = {
  power: number | null; tc: number | null; kills: number | null; rank: number | null;
  name: string | null; gid: number | null; avatar: string | null;
  tag: string | null; // tracked alliance they were in
  outside: string | null; // otherwise: another alliance's tag, or "no alliance" (null = not looked up)
  at: string; // when it was recorded
};

/**
 * Every member's whereabouts by tracking day, from both tracked rosters and the lookups of members
 * who were away from them (roster.outside_snapshots). A tracked roster beats a lookup on the same day;
 * between two rosters the later snapshot wins. `days` is every day with a tracked snapshot.
 */
async function presence(uid?: number): Promise<{ days: string[]; snaps: SnapshotRow[]; by: Map<number, Map<string, Presence>> }> {
  const snaps = (await Promise.all(ALLIANCES.map((a) => dailySnapshots(a.tag)))).flat();
  const pool = await db();
  const ids = snaps.map((s) => s.id);
  const [{ rows: inRows }, { rows: outRows }] = await Promise.all([
    pool.query<MemberRow>(
      `SELECT * FROM roster.member_snapshots WHERE snapshot_id = ANY($1::bigint[])${uid != null ? " AND uid = $2" : ""}`,
      uid != null ? [ids, uid] : [ids]),
    pool.query<OutsideRow>(
      `SELECT * FROM roster.outside_snapshots${uid != null ? " WHERE uid = $1" : ""} ORDER BY taken_at`, uid != null ? [uid] : []),
  ]);
  const snapById = new Map(snaps.map((s) => [s.id, s]));
  const by = new Map<number, Map<string, Presence>>();
  const put = (id: number, d: string, p: Presence, wins: (old: Presence) => boolean) => {
    if (!by.has(id)) by.set(id, new Map());
    const m = by.get(id)!, old = m.get(d);
    if (!old || wins(old)) m.set(d, p);
  };
  for (const r of inRows) {
    const s = snapById.get(r.snapshot_id)!;
    put(r.uid, day(s.taken_at), {
      power: r.power, tc: r.town_center_level, kills: r.kills, rank: r.alliance_rank,
      name: r.nick_name, gid: r.governor_id, avatar: r.avatar_url, tag: s.tag, outside: null, at: s.taken_at,
    }, (old) => !old.tag || t(s.taken_at) > t(old.at));
  }
  for (const r of outRows) {
    const tracked = ALLIANCES.find((a) => a.aid === r.aid); // caught moving between the two roster calls
    put(r.uid, day(r.taken_at), {
      power: r.power, tc: r.town_center_level, kills: r.kills, rank: tracked ? r.alliance_rank : null,
      name: r.nick_name, gid: r.governor_id, avatar: r.avatar_url,
      tag: tracked?.tag ?? null, outside: tracked ? null : r.alliance_abbr || (r.aid ? r.alliance_name : null) || NO_ALLIANCE,
      at: r.taken_at,
    }, (old) => !old.tag && t(r.taken_at) > t(old.at));
  }
  const days = [...new Set(snaps.map((s) => day(s.taken_at)))].sort();
  return { days, snaps, by };
}

export type NameRun = { name: string; from: string; to: string };

/** Consecutive days under the same name, oldest first (days with no sighting don't break a run). */
function nameRuns(byDay: Map<string, Presence> | undefined): NameRun[] {
  const runs: NameRun[] = [];
  for (const d of [...(byDay?.keys() ?? [])].sort()) {
    const name = byDay!.get(d)!.name;
    if (!name) continue;
    const last = runs.at(-1);
    if (last?.name === name) last.to = d;
    else runs.push({ name, from: d, to: d });
  }
  return runs;
}

/** The label for where someone was: a tracked tag, another alliance's tag, or "no alliance". */
const whereOf = (p: Presence | undefined): string | null => p?.tag ?? p?.outside ?? null;

function growth(spark: [string, number | null][]): Pick<MemberStat, "spark" | "growthPct" | "growthDays"> {
  const known = spark.filter((p): p is [string, number] => p[1] != null);
  if (known.length < 2 || !known[0][1]) return { spark, growthPct: null, growthDays: 0 };
  const [d0, p0] = known[0], [d1, p1] = known[known.length - 1];
  return { spark, growthPct: ((p1 - p0) / p0) * 100, growthDays: Math.round((t(d1) - t(d0)) / DAY) };
}

/** Days since a power series last changed (null with fewer than two points). */
function flatDays(seen: [string, number][], nowDay: string): number | null {
  if (seen.length < 2) return null;
  let since = seen[seen.length - 1][0];
  for (let i = seen.length - 1; i > 0; i--) {
    if (seen[i][1] !== seen[i - 1][1]) break;
    since = seen[i - 1][0];
  }
  return Math.round((t(nowDay) - t(since)) / DAY);
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function group(members: MemberStat[], total: number, keyOf: (m: MemberStat) => string | null,
  labelOf: (k: string) => string, order: (a: string, b: string) => number): BreakdownRow[] {
  const groups = new Map<string, MemberStat[]>();
  for (const m of members) {
    const k = keyOf(m);
    if (k == null) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(m);
  }
  return [...groups.entries()].sort(([a], [b]) => order(a, b)).map(([k, ms]) => {
    const powers = ms.map((m) => m.power ?? 0);
    const sum = powers.reduce((a, b) => a + b, 0);
    const pcts = ms.map((m) => m.pct7).filter((n): n is number => n != null);
    return {
      key: k, label: labelOf(k), count: ms.length, power: sum, share: total ? sum / total : 0,
      avg: sum / ms.length, median: median(powers),
      growth7: pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null,
      flat: ms.filter((m) => (m.flatDays ?? 0) >= 3).length,
    };
  });
}

const BANDS: [number, string][] = [
  [100e6, "100M+"], [75e6, "75–100M"], [50e6, "50–75M"], [25e6, "25–50M"], [10e6, "10–25M"], [5e6, "5–10M"], [0, "Under 5M"],
];

function breakdowns(members: MemberStat[]): Breakdowns {
  const powers = members.map((m) => m.power ?? 0).sort((a, b) => b - a);
  const total = powers.reduce((a, b) => a + b, 0);
  const topShare = (n: number) => (total ? powers.slice(0, n).reduce((a, b) => a + b, 0) / total : 0);
  return {
    byRank: group(members, total, (m) => (m.rank != null ? String(m.rank) : null), (k) => `R${k}`, (a, b) => +b - +a),
    byTc: group(members, total, (m) => (m.tc != null ? String(m.tc) : null), (k) => `TC${k}`, (a, b) => +b - +a),
    byBand: group(members, total,
      (m) => String(BANDS.findIndex(([min]) => (m.power ?? 0) >= min)),
      (k) => BANDS[+k][1], (a, b) => +a - +b),
    top5: topShare(5), top10: topShare(10), top20: topShare(20),
    median: median(powers), mean: powers.length ? total / powers.length : 0,
  };
}

const names = (ms: MemberStat[], note: (m: MemberStat) => string) =>
  ms.map((m) => ({ uid: m.uid, name: m.name, note: note(m) }));

function insights(d: Omit<Dashboard, "insights" | "breakdowns">, b: Breakdowns): Insight[] {
  const out: Insight[] = [];
  const ms = d.members;
  const enoughHistory = d.series.length >= 2;
  const span = d.historyDays >= 7 ? "this week" : `since ${d.base7}`;

  if (enoughHistory) {
    const byGain = ms.filter((m) => m.d7 != null).sort((a, b) => b.d7! - a.d7!);
    if (byGain[0]?.d7)
      out.push({ tone: "good", title: `Biggest gains ${span}`,
        members: names(byGain.slice(0, 5), (m) => `+${fmt(m.d7)}`) });
    const byPct = ms.filter((m) => m.pct7 != null && (m.power ?? 0) >= 5e6).sort((a, b) => b.pct7! - a.pct7!);
    if (byPct[0]?.pct7)
      out.push({ tone: "good", title: `Fastest growth ${span}`, detail: "Accounts over 5M power, by % gained.",
        members: names(byPct.slice(0, 5), (m) => `+${m.pct7!.toFixed(1)}%`) });

    const growing = ms.filter((m) => (m.d7 ?? 0) > 0).length;
    const shrinking = ms.filter((m) => (m.d7 ?? 0) < 0);
    out.push({
      tone: growing / Math.max(ms.length, 1) >= 0.7 ? "good" : "info",
      title: `${growing} of ${ms.length} members grew ${span}`,
      detail: shrinking.length ? `${shrinking.length} lost power (troop losses or dismissals).` : undefined,
      members: shrinking.length ? names(shrinking.sort((a, b) => a.d7! - b.d7!).slice(0, 5), (m) => fmt(m.d7)) : undefined,
    });
  }

  const flat = ms.filter((m) => (m.flatDays ?? 0) >= 3).sort((a, b) => (b.flatDays ?? 0) - (a.flatDays ?? 0));
  if (flat.length)
    out.push({ tone: flat.some((m) => (m.flatDays ?? 0) >= 7) ? "bad" : "warn",
      title: `${flat.length} member${flat.length === 1 ? " hasn't" : "s haven't"} grown in 3+ days`,
      detail: "Power hasn't changed, which usually means they haven't logged in.",
      members: names(flat.slice(0, 8), (m) => `${m.flatDays}d, ${fmt(m.power)}`) });

  const moves = ms.filter((m) => m.rankWas != null && m.rank != null && m.rank !== m.rankWas);
  if (moves.length)
    out.push({ tone: "info", title: `${moves.length} rank change${moves.length === 1 ? "" : "s"} ${span}`,
      members: names(moves, (m) => `R${m.rankWas} → R${m.rank}`) });

  const now = d.aliases.at(-1), before = d.aliases.at(-2);
  if (now && before && now.from > d.base7) {
    const what = [now.abbr !== before.abbr && `tag [${before.abbr}] → [${now.abbr}]`,
      now.name !== before.name && `name ${before.name} → ${now.name}`].filter(Boolean).join(", ");
    out.push({ tone: "info", title: `Alliance renamed in game ${span}`,
      detail: `${what} on ${now.from}. Tracking follows the alliance's permanent id, so history carries on.` });
  }

  const renamed = ms.filter((m) => m.renamedFrom);
  if (renamed.length)
    out.push({ tone: "info", title: `${renamed.length} name change${renamed.length === 1 ? "" : "s"} ${span}`,
      members: names(renamed, (m) => `was ${m.renamedFrom}`) });

  const tcUps = ms.filter((m) => (m.tc30 ?? 0) > 0);
  if (tcUps.length)
    out.push({ tone: "good", title: `${tcUps.length} Town Center upgrade${tcUps.length === 1 ? "" : "s"}`,
      members: names(tcUps.sort((a, b) => (b.tc ?? 0) - (a.tc ?? 0)), (m) => `now TC${m.tc}`) });

  const fresh = ms.filter((m) => m.isNew);
  if (fresh.length || d.left7)
    out.push({ tone: "info", title: `Roster: +${fresh.length} joined, −${d.left7} left ${span}`,
      members: [
        ...names(fresh, (m) => (m.returning ? "came back" : m.cameFrom && m.cameFrom !== NO_ALLIANCE ? `from ${m.cameFrom}` : `joined, ${fmt(m.power)}`)),
        ...d.left.filter((l) => l.lastSeen >= d.base7).map((l) => ({
          uid: l.uid, name: l.name,
          note: l.nowIn ? `moved to ${l.nowIn}` : l.nowOutside && l.nowOutside !== NO_ALLIANCE ? `now in ${l.nowOutside}` : "left" })),
      ] });

  // Kingdom position: gap to the alliances directly above and below.
  const me = d.board.findIndex((r) => r.ours);
  if (me >= 0) {
    const mine = d.board[me];
    const gap = (o: BoardStat, label: string) => {
      const g = Math.abs((mine.score ?? 0) - (o.score ?? 0));
      const was = mine.d7 != null && o.d7 != null ? Math.abs((mine.score! - mine.d7) - (o.score! - o.d7)) : null;
      const trend = was == null ? "" : g > was ? `, widened by ${fmt(g - was)} ${span}` : g < was ? `, narrowed by ${fmt(was - g)} ${span}` : "";
      return `${label} [${o.abbr}] by ${fmt(g)}${trend}`;
    };
    const parts = [];
    if (d.board[me - 1]) parts.push(gap(d.board[me - 1], "Behind"));
    if (d.board[me + 1]) parts.push(gap(d.board[me + 1], "Ahead of"));
    const top10 = d.board.slice(0, 10).filter((r) => r.d7 != null && r.score);
    const avgPct = top10.length ? top10.reduce((a, r) => a + r.d7! / (r.score! - r.d7!), 0) / top10.length * 100 : null;
    const myPct = mine.d7 != null && mine.score ? (mine.d7 / (mine.score - mine.d7)) * 100 : null;
    out.push({ tone: mine.rank === 1 ? "good" : "info", title: `#${mine.rank} in kingdom #${d.kid} by alliance power`,
      detail: [parts.join(". "),
        myPct != null && avgPct != null ? `Grew ${myPct.toFixed(1)}% ${span} vs ${avgPct.toFixed(1)}% average for the top 10` : ""]
        .filter(Boolean).map((s) => s + ".").join(" ") });
  }

  out.push({ tone: "info", title: `Top 10 members hold ${(b.top10 * 100).toFixed(0)}% of power`,
    detail: `Top 5: ${(b.top5 * 100).toFixed(0)}%, top 20: ${(b.top20 * 100).toFixed(0)}%. Median member: ${fmt(b.median)}, average: ${fmt(b.mean)}.` });

  return out;
}

export async function getDashboard(tag: string): Promise<Dashboard | null> {
  const snaps = await dailySnapshots(tag);
  if (!snaps.length) return null;
  const latest = snaps[snaps.length - 1];
  const first = snaps[0];
  const now = t(latest.taken_at);
  const [b1, b7, b30] = [1, 7, 30].map((d) => baseline(snaps, now, d));
  const mem = await membersBySnapshot([latest.id]);
  const cur = mem.get(latest.id) ?? new Map<number, MemberRow>();
  // Whereabouts across both alliances and away lookups, so a member's numbers carry on when they
  // switch alliance or leave and come back.
  const P = await presence();
  const at = (uid: number, d: string) => P.by.get(uid)?.get(d);
  const firstDay = day(first.taken_at), latestDay = day(latest.taken_at), day7 = day(b7.taken_at);
  const days = P.days.filter((d) => d >= firstDay && d <= latestDay);

  const delta = (uid: number, base: SnapshotRow, field: "power" | "tc" | "kills") => {
    if (base.id === latest.id) return null;
    const a = at(uid, day(base.taken_at))?.[field];
    const m = cur.get(uid);
    const b = field === "power" ? m?.power : field === "tc" ? m?.town_center_level : m?.kills;
    return a == null || b == null ? null : b - a;
  };

  const members: MemberStat[] = [...cur.values()].map((m) => {
    const history = days.map((d) => [d, d === latestDay ? m.power : at(m.uid, d)?.power ?? null] as [string, number | null]);
    const seen = history.filter((h): h is [string, number] => h[1] != null);
    // The current stint in this alliance: walk back from today while they were here.
    let i = days.length - 1;
    while (i > 0 && at(m.uid, days[i - 1])?.tag === tag) i--;
    const joined = days[i] ?? latestDay;
    const before = i > 0 ? at(m.uid, days[i - 1]) : undefined;
    const fromStart = joined === firstDay;
    const returning = !fromStart && days.slice(0, i).some((d) => at(m.uid, d)?.tag === tag);
    const old7 = at(m.uid, day7);
    const d7 = delta(m.uid, b7, "power");
    const runs = nameRuns(P.by.get(m.uid));
    const name = m.nick_name ?? String(m.uid);
    const aka = [...new Set(runs.map((r) => r.name).reverse())].filter((n) => n !== name);
    const prevRun = runs.length > 1 && runs.at(-1)!.name === name && runs.at(-1)!.from > day7 ? runs.at(-2)! : null;
    return {
      uid: m.uid,
      gid: m.governor_id,
      name,
      avatar: avatarSrc(m.avatar_url),
      rank: m.alliance_rank,
      rankWas: old7?.tag === tag ? old7.rank : null,
      power: m.power,
      tc: m.town_center_level,
      kills: m.kills,
      d1: delta(m.uid, b1, "power"),
      d7,
      d30: delta(m.uid, b30, "power"),
      pct7: d7 != null && old7?.power ? (d7 / old7.power) * 100 : null,
      tc30: delta(m.uid, b30, "tc"),
      k7: delta(m.uid, b7, "kills"),
      flatDays: flatDays(seen, latestDay),
      firstSeen: fromStart ? null : joined,
      isNew: !fromStart && joined > day7,
      cameFrom: fromStart ? null : whereOf(before),
      returning,
      aka,
      renamedFrom: prevRun?.name ?? null,
      ...growth(history.slice(-90)),
    };
  });

  // Members seen here in the last 30 days who aren't in the latest roster, and where they are now.
  const gone = new Map<number, Departed>();
  const recent = snaps.filter((s) => t(s.taken_at) >= now - 30 * DAY);
  const { rows: past } = await (await db()).query<MemberRow>(
    "SELECT * FROM roster.member_snapshots WHERE snapshot_id = ANY($1::bigint[])", [recent.map((s) => s.id)]);
  const snapDay = new Map(recent.map((s) => [s.id, day(s.taken_at)]));
  for (const m of past) {
    if (cur.has(m.uid)) continue;
    const seenDay = snapDay.get(m.snapshot_id)!;
    if ((gone.get(m.uid)?.lastSeen ?? "") > seenDay) continue;
    const latestSeen = [...(P.by.get(m.uid)?.values() ?? [])].sort((a, b) => t(b.at) - t(a.at))[0];
    const elsewhere = latestSeen && latestSeen.tag !== tag ? latestSeen : undefined;
    gone.set(m.uid, {
      uid: m.uid, name: m.nick_name ?? String(m.uid), gid: m.governor_id, avatar: avatarSrc(m.avatar_url),
      power: m.power, lastSeen: seenDay,
      nowIn: elsewhere?.tag ?? null, nowOutside: elsewhere?.outside ?? null, powerNow: elsewhere?.power ?? null,
    });
  }
  const left = [...gone.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));

  // Kingdom board: match tracked alliances by id (tags change; the board can lag behind a rename),
  // and show their current name from their own latest snapshot.
  const { rows: trackedNow } = await (await db()).query<SnapshotRow>(
    "SELECT DISTINCT ON (tag) * FROM roster.snapshots ORDER BY tag, taken_at DESC");
  const { rows: boardRows } = await (await db()).query<BoardRow>(
    "SELECT * FROM roster.kingdom_alliances WHERE snapshot_id = ANY($1::bigint[]) ORDER BY rank", [[latest.id, b7.id]]);
  const then = new Map(boardRows.filter((r) => b7.id !== latest.id && r.snapshot_id === b7.id).map((r) => [r.aid, r]));
  const board: BoardStat[] = boardRows.filter((r) => r.snapshot_id === latest.id).map((r) => {
    const old = then.get(r.aid);
    const tracked = ALLIANCES.find((a) => a.aid === r.aid);
    return {
      rank: r.rank, abbr: tracked?.tag ?? r.abbr,
      name: (tracked && trackedNow.find((s) => s.tag === tracked.tag)?.alliance_name) || r.name, score: r.score,
      d7: old && r.score != null && old.score != null ? r.score - old.score : null,
      rankWas: old?.rank ?? null,
      ours: r.aid === latest.aid,
      tracked: TRACKED_AIDS.has(r.aid),
    };
  });

  const aDelta = (base: SnapshotRow) =>
    base.id === latest.id || base.alliance_power == null || latest.alliance_power == null
      ? null : latest.alliance_power - base.alliance_power;

  const aliases: AllianceAlias[] = [];
  for (const s of snaps) {
    const last = aliases.at(-1);
    if (last && last.abbr === s.abbr && last.name === s.alliance_name) last.to = day(s.taken_at);
    else aliases.push({ abbr: s.abbr, name: s.alliance_name, from: day(s.taken_at), to: day(s.taken_at) });
  }

  const base: Omit<Dashboard, "insights" | "breakdowns"> = {
    tag: latest.tag, aid: latest.aid, kid: latest.kid, name: latest.alliance_name, abbr: latest.abbr, aliases,
    takenAt: latest.taken_at, firstAt: first.taken_at, ageHours: (Date.now() - now) / 3_600_000,
    historyDays: Math.floor((now - t(first.taken_at)) / DAY),
    base7: day(b7.taken_at), base30: day(b30.taken_at),
    power: latest.alliance_power, power7: aDelta(b7),
    count: latest.member_count, powerRank: latest.power_rank,
    joined7: members.filter((m) => m.isNew).length,
    left7: left.filter((m) => m.lastSeen >= day(b7.taken_at)).length,
    members, left, board,
    series: snaps.map((s) => ({ date: day(s.taken_at), power: s.alliance_power, count: s.member_count })),
  };
  const b = breakdowns(members);
  return { ...base, breakdowns: b, insights: insights(base, b) };
}

/** Headline numbers for each tracked alliance, for the switcher. */
export async function getAllianceSummaries(): Promise<{ tag: string; label: string; name: string | null; power: number | null; count: number | null }[]> {
  const { rows } = await (await db()).query<SnapshotRow>(
    "SELECT DISTINCT ON (tag) * FROM roster.snapshots ORDER BY tag, taken_at DESC");
  return ALLIANCES.map((a) => {
    const s = rows.find((r) => r.tag === a.tag);
    return { tag: a.tag, label: a.label, name: s?.alliance_name ?? null, power: s?.alliance_power ?? null, count: s?.member_count ?? null };
  });
}

export type MemberHistoryPoint = {
  date: string; power: number | null; tc: number | null; kills: number | null;
  rank: number | null; inAlliance: boolean; tag: string | null;
  outside: string | null; // away from the tracked alliances: where the lookup found them ("no alliance" = none)
};
export type MemberHistory = {
  uid: number; gid: number | null; name: string; avatar: string | null;
  current: MemberRow | null; // null if they're in no tracked alliance now
  currentTag: string | null;
  allianceRankByPower: number | null; allianceSize: number;
  away: { where: string; power: number | null; date: string } | null; // latest sighting outside, if not in one now
  names: NameRun[]; // every name they've gone by, oldest first
  history: MemberHistoryPoint[];
};

/**
 * One member's daily history across the tracked alliances, with days away filled in from the
 * lookups made while they weren't in either (so leaving, switching and coming back don't break it).
 */
export async function getMemberHistory(uid: number): Promise<MemberHistory | null> {
  if (!Number.isSafeInteger(uid)) return null;
  const { days, snaps, by } = await presence(uid);
  const mine = by.get(uid);
  if (!mine?.size || ![...mine.values()].some((p) => p.tag)) return null;
  const known = [...mine.keys()].sort();
  const history: MemberHistoryPoint[] = [...new Set([...days, ...known])].sort().filter((d) => d >= known[0]).map((d) => {
    const p = mine.get(d);
    return {
      date: d, power: p?.power ?? null, tc: p?.tc ?? null, kills: p?.kills ?? null,
      rank: p?.tag ? p.rank : null, inAlliance: !!p?.tag, tag: p?.tag ?? null, outside: p?.outside ?? null,
    };
  });
  const last = [...mine.values()].sort((a, b) => t(b.at) - t(a.at))[0];
  const lastIn = [...mine.values()].filter((p) => p.tag).sort((a, b) => t(b.at) - t(a.at))[0];

  // Are they in the latest roster of the alliance they were last seen in?
  const latestOfTag = snaps.filter((s) => s.tag === lastIn.tag).at(-1)!;
  const roster = [...((await membersBySnapshot([latestOfTag.id])).get(latestOfTag.id)?.values() ?? [])]
    .sort((a, b) => (b.power ?? 0) - (a.power ?? 0));
  const idx = roster.findIndex((m) => m.uid === uid);
  return {
    uid, gid: last.gid ?? lastIn.gid, name: last.name ?? lastIn.name ?? String(uid), avatar: avatarSrc(last.avatar ?? lastIn.avatar),
    current: idx >= 0 ? roster[idx] : null,
    currentTag: idx >= 0 ? lastIn.tag : null,
    allianceRankByPower: idx >= 0 ? idx + 1 : null, allianceSize: roster.length,
    names: nameRuns(mine),
    away: idx < 0 && last.outside ? { where: last.outside, power: last.power, date: day(last.at) } : null,
    history,
  };
}

export { findAlliance };
