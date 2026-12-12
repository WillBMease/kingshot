// Turn stored snapshots into dashboard, breakdown, insight and member-history views.
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { db, type BoardRow, type MemberRow, type OutsideRow, type SnapshotRow, type WatchSnapshotRow } from "./db.ts";
import { ALLIANCES, findAlliance, HOME, KID, NO_ALLIANCE, TRACKED_AIDS } from "./config.ts";
import { dayKey } from "./days.ts";
import { avatarsOf, withAvatars } from "./avatars.ts";
import { avatarSrc, fmt, idleText } from "./format.ts";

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
  idleHours: number | null; // hours since their power last changed in the hourly rosters (null = too little data)
  idleAtLeast: boolean; // no change seen at all: idleHours is how long we've watched, a lower bound
  spark: [string, number | null][]; // daily power over the last 90 tracked days (null = not in alliance)
  growthPct: number | null; // % change from their first to last point in `spark`
  growthDays: number; // days between those two points
};

export type Departed = {
  uid: number; name: string; gid: number | null; avatar: string | null; power: number | null; lastSeen: string;
  nowIn: string | null; // tag of another tracked alliance they're in now
  nowOutside: string | null; // otherwise where the latest lookup found them: an alliance tag or "no alliance"
  powerNow: number | null; // their power in that latest sighting
  nowAid: number | null; // that alliance's id (links to its page if it's a top alliance)
};
export type BoardStat = {
  rank: number | null; abbr: string | null; name: string | null; score: number | null;
  d7: number | null; rankWas: number | null; ours: boolean; tracked: boolean;
};
export type SeriesPoint = { date: string; power: number | null; count: number | null };
export type HourPoint = { at: string; power: number | null; count: number | null };
/** One hourly roster: how many members' power changed since the roster before it (a proxy for being online). */
export type PulsePoint = { at: string; active: number; of: number };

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
  members?: { uid: number; name: string; avatar: string | null; note?: string }[];
  /** Where to read more: a path under the alliance (e.g. "changes?type=rank"), or an absolute path. */
  link?: string;
};

/** A stretch of days the alliance used one in-game tag and name. */
export type AllianceAlias = { abbr: string | null; name: string | null; from: string; to: string };

export type Dashboard = {
  tag: string; aid: number | null; kid: number; name: string | null;
  abbr: string | null; // in-game tag in the latest snapshot (can differ from `tag`, our permanent name)
  aliases: AllianceAlias[]; // every tag/name combination seen, oldest first
  hourly: HourPoint[]; // alliance power at every snapshot in the last 48 hours
  pulse: PulsePoint[]; // members active per hourly roster over the last week
  cadence: "hourly" | "daily"; // how often this alliance's roster is checked (daily: the census)
  profiled?: boolean; // another alliance with full member profiles on file (readiness tab)
  takenAt: string; firstAt: string; historyDays: number; ageHours: number;
  base7: string; base30: string;
  power: number | null; power7: number | null; count: number | null; powerRank: number | null;
  joined7: number; left7: number;
  members: MemberStat[]; left: Departed[]; board: BoardStat[]; series: SeriesPoint[];
  breakdowns: Breakdowns; insights: Insight[];
};

/** Last snapshot of each tracking day for one alliance, so several runs a day don't skew deltas. */
export async function dailySnapshots(tag: string): Promise<SnapshotRow[]> {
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

export async function membersBySnapshot(ids: number[]): Promise<Map<number, Map<number, MemberRow>>> {
  const out = new Map<number, Map<number, MemberRow>>();
  if (!ids.length) return out;
  const rows = await withAvatars((await (await db()).query<MemberRow>(
    "SELECT * FROM roster.member_snapshots WHERE snapshot_id = ANY($1::bigint[])", [ids])).rows);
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
  aid: number | null; // the alliance's id, whichever it was (null = none / unknown)
  outside: string | null; // otherwise: another alliance's tag, or "no alliance" (null = not looked up)
  kid?: number | null; // kingdom of that sighting, when known (another kingdom's rosters: neighbours, a KvK opponent)
  at: string; // when it was recorded
};

/** Tracking day of a timestamp, in SQL (same 12h shift as lib/days.ts). */
const SQL_DAY = "((taken_at AT TIME ZONE 'UTC') - interval '12 hours')::date";

/** The last watched-alliance snapshot of each tracking day, oldest first (optionally for one alliance). */
export async function dailyWatchSnapshots(aid?: number): Promise<WatchSnapshotRow[]> {
  const { rows } = await (await db()).query<WatchSnapshotRow>(
    `SELECT DISTINCT ON (aid, d) * FROM (SELECT *, ${SQL_DAY} AS d FROM roster.watch_snapshots
       ${aid != null ? "WHERE aid = $1" : ""}) w ORDER BY aid, d, taken_at DESC`, aid != null ? [aid] : []);
  return rows.sort((x, y) => t(x.taken_at) - t(y.taken_at));
}

/**
 * Members' whereabouts by tracking day, from the tracked rosters, the other top alliances' rosters
 * (roster.watch_*) and the lookups of members who were in none of them (roster.outside_snapshots).
 * A tracked roster beats anything else on the same day; otherwise the later sighting wins.
 * Only for `uids` (everyone if omitted). `days` is every day with a tracked snapshot.
 */
export async function presence(uids?: number[], { lookups = false } = {}): Promise<{ days: string[]; snaps: SnapshotRow[]; by: Map<number, Map<string, Presence>> }> {
  const [snaps, watch] = await Promise.all([
    Promise.all(ALLIANCES.map((a) => dailySnapshots(a.tag))).then((x) => x.flat()),
    dailyWatchSnapshots(),
  ]);
  const pool = await db();
  const only = uids ? " AND uid = ANY($2::bigint[])" : "";
  const args = (ids: unknown) => (uids ? [ids, uids] : [ids]);
  const [{ rows: inRows }, { rows: watchRows }, { rows: outRows }] = await Promise.all([
    pool.query<MemberRow>(`SELECT * FROM roster.member_snapshots WHERE snapshot_id = ANY($1::bigint[])${only}`,
      args(snaps.map((s) => s.id))),
    pool.query<MemberRow>(`SELECT * FROM roster.watch_members WHERE snapshot_id = ANY($1::bigint[])${only}`,
      args(watch.map((s) => s.id))),
    pool.query<OutsideRow>(
      `SELECT * FROM roster.outside_snapshots WHERE true${uids ? " AND uid = ANY($1::bigint[])" : ""} ORDER BY taken_at`,
      uids ? [uids] : []),
  ]);
  const snapById = new Map(snaps.map((s) => [s.id, s]));
  const watchById = new Map(watch.map((s) => [s.id, s]));
  // Latest avatar per player (roster rows no longer carry one; older rows may, the latest wins).
  const av = await avatarsOf([...inRows, ...watchRows, ...outRows].map((r) => r.uid));
  const avatar = (r: { uid: number; avatar_url: string | null }) => av.get(r.uid) ?? r.avatar_url;
  const by = new Map<number, Map<string, Presence>>();
  const put = (id: number, p: Presence) => {
    if (!by.has(id)) by.set(id, new Map());
    const m = by.get(id)!, d = day(p.at), old = m.get(d);
    if (!old || (p.tag && !old.tag) || (!!p.tag === !!old.tag && t(p.at) > t(old.at))) m.set(d, p);
  };
  for (const r of inRows) {
    const s = snapById.get(r.snapshot_id)!;
    put(r.uid, { power: r.power, tc: r.town_center_level, kills: r.kills, rank: r.alliance_rank,
      name: r.nick_name, gid: r.governor_id, avatar: avatar(r), tag: s.tag, aid: s.aid, outside: null, at: s.taken_at });
  }
  for (const r of watchRows) {
    const s = watchById.get(r.snapshot_id)!;
    put(r.uid, { power: r.power, tc: r.town_center_level, kills: r.kills, rank: r.alliance_rank,
      name: r.nick_name, gid: r.governor_id, avatar: avatar(r), tag: null, aid: s.aid,
      outside: s.abbr || s.name || String(s.aid), kid: s.kid ?? KID, at: s.taken_at });
  }
  for (const r of outRows) {
    const tracked = ALLIANCES.find((a) => a.aid === r.aid); // caught moving between the two roster calls
    put(r.uid, { power: r.power, tc: r.town_center_level, kills: r.kills, rank: tracked ? r.alliance_rank : null,
      name: r.nick_name, gid: r.governor_id, avatar: avatar(r), tag: tracked?.tag ?? null, aid: r.aid,
      outside: tracked ? null : r.alliance_abbr || (r.aid ? r.alliance_name : null) || NO_ALLIANCE, kid: r.kid, at: r.taken_at });
  }
  if (lookups && uids?.length) {
    // The position pass's daily lookups (any player in the kingdom), only for days no roster covers.
    const { rows } = await pool.query<{ uid: number; seen_at: string; governor_id: number | null; nick_name: string | null;
      aid: number | null; abbr: string | null; alliance_name: string | null; alliance_rank: number | null; power: number | null;
      town_center_level: number | null; kills: number | null; avatar_url: string | null }>(
      `SELECT d.uid, d.seen_at, d.aid, d.alliance_rank, d.power, d.town_center_level, d.kills, p.governor_id,
              (SELECT n.name FROM roster.player_names n WHERE n.uid = d.uid AND n.first_day <= d.day ORDER BY n.first_day DESC LIMIT 1) AS nick_name,
              a.abbr, a.name AS alliance_name, av.avatar_url
       FROM roster.player_days d LEFT JOIN roster.players p USING (uid) LEFT JOIN roster.alliance_names a ON a.aid = d.aid
       LEFT JOIN roster.avatars av ON av.uid = d.uid
       WHERE d.uid = ANY($1::bigint[]) ORDER BY d.seen_at`, [uids]);
    for (const r of rows) {
      if (by.get(r.uid)?.has(day(r.seen_at))) continue;
      const tracked = ALLIANCES.find((a) => a.aid === r.aid);
      put(r.uid, { power: r.power, tc: r.town_center_level, kills: r.kills, rank: tracked ? r.alliance_rank : null,
        name: r.nick_name, gid: r.governor_id, avatar: r.avatar_url, tag: tracked?.tag ?? null, aid: r.aid,
        outside: tracked ? null : r.abbr || r.alliance_name || NO_ALLIANCE, at: r.seen_at });
    }
  }
  const days = [...new Set(snaps.map((s) => day(s.taken_at)))].sort();
  return { days, snaps, by };
}

/** The label for where someone was: a tracked tag, another alliance's tag, or "no alliance". */
export const whereOf = (p: Presence | undefined): string | null => p?.tag ?? p?.outside ?? null;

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
  ms.map((m) => ({ uid: m.uid, name: m.name, avatar: m.avatar, note: note(m) }));

/** Fold case and accents so "Arizoña" and "ARIZONA" count as the same word. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * When many members rename at once around a shared word (an alliance joke or event theme, like
 * everyone becoming "Arizona …"), find that word: the longest text of 4+ letters that appears in at
 * least five new names (and a third of them) without being in the old name.
 */
export function nameTheme(pairs: [now: string, was: string][]): { text: string; count: number } | null {
  if (pairs.length < 5) return null;
  const counts = new Map<string, number>();
  for (const [now, was] of pairs) {
    const n = fold(now), w = fold(was), seen = new Set<string>();
    for (let len = 4; len <= Math.min(16, n.length); len++)
      for (let i = 0; i + len <= n.length; i++) {
        const sub = n.slice(i, i + len);
        if (!/^[\p{L}\p{N}][\p{L}\p{N} ]*[\p{L}\p{N}]$/u.test(sub) || w.includes(sub) || seen.has(sub)) continue;
        seen.add(sub);
        counts.set(sub, (counts.get(sub) ?? 0) + 1);
      }
  }
  const need = Math.max(5, Math.ceil(pairs.length / 3));
  // The most shared text, stretched to the longest variant most of those names still share
  // ("Arizon" → "Arizona" even when a few wrote "Arizoñia").
  const top = Math.max(0, ...counts.values());
  if (top < need) return null;
  let best: [string, number] = ["", 0];
  for (const [sub, c] of counts)
    if (c >= Math.max(need, top * 0.8) && (sub.length > best[0].length || (sub.length === best[0].length && c > best[1]))) best = [sub, c];
  // Show it the way most people wrote it.
  const spellings = new Map<string, number>();
  for (const [now] of pairs) {
    const at = fold(now).indexOf(best[0]);
    if (at < 0) continue;
    const raw = [...now.normalize("NFD")].filter((ch) => !/\p{M}/u.test(ch)).join("").slice(at, at + best[0].length);
    spellings.set(raw, (spellings.get(raw) ?? 0) + 1);
  }
  const text = [...spellings].sort((a, b) => b[1] - a[1])[0]?.[0] ?? best[0];
  return { text, count: best[1] };
}

function insights(d: Omit<Dashboard, "insights" | "breakdowns">, b: Breakdowns): Insight[] {
  const out: Insight[] = [];
  const ms = d.members;
  const enoughHistory = d.series.length >= 2;
  const span = d.historyDays >= 7 ? "this week" : `since ${d.base7}`;

  if (enoughHistory) {
    const byGain = ms.filter((m) => m.d7 != null).sort((a, b) => b.d7! - a.d7!);
    if (byGain[0]?.d7)
      out.push({ tone: "good", title: `Biggest gains ${span}`, link: "growth",
        members: names(byGain.slice(0, 5), (m) => `+${fmt(m.d7)}`) });
    const byPct = ms.filter((m) => m.pct7 != null && (m.power ?? 0) >= 5e6).sort((a, b) => b.pct7! - a.pct7!);
    if (byPct[0]?.pct7)
      out.push({ tone: "good", title: `Fastest growth ${span}`, link: "growth", detail: "Accounts over 5M power, by % gained.",
        members: names(byPct.slice(0, 5), (m) => `+${m.pct7!.toFixed(1)}%`) });

    const growing = ms.filter((m) => (m.d7 ?? 0) > 0).length;
    const shrinking = ms.filter((m) => (m.d7 ?? 0) < 0);
    out.push({
      tone: growing / Math.max(ms.length, 1) >= 0.7 ? "good" : "info",
      title: `${growing} of ${ms.length} members grew ${span}`, link: "growth",
      detail: shrinking.length ? `${shrinking.length} lost power (troop losses or dismissals).` : undefined,
      members: shrinking.length ? names(shrinking.sort((a, b) => a.d7! - b.d7!).slice(0, 5), (m) => fmt(m.d7)) : undefined,
    });
  }

  const known = ms.filter((m) => m.idleHours != null);
  if (known.length >= ms.length / 2) {
    const active = known.filter((m) => m.idleHours! < 24).length;
    const quiet = known.filter((m) => m.idleHours! >= 24).sort((a, b) => b.idleHours! - a.idleHours!);
    out.push({
      tone: active / known.length >= 0.8 ? "good" : active / known.length >= 0.6 ? "info" : "warn",
      title: `${active} of ${known.length} members grew in the last 24 hours`, link: "activity",
      detail: "From the hourly rosters: any change in power counts (training, building, research).",
      members: quiet.length ? names(quiet.slice(0, 6), (m) => `${m.idleAtLeast ? "no change in " : ""}${idleText(m.idleHours!)}`) : undefined,
    });
  }

  const flat = ms.filter((m) => (m.flatDays ?? 0) >= 3).sort((a, b) => (b.flatDays ?? 0) - (a.flatDays ?? 0));
  if (flat.length)
    out.push({ tone: flat.some((m) => (m.flatDays ?? 0) >= 7) ? "bad" : "warn",
      title: `${flat.length} member${flat.length === 1 ? " hasn't" : "s haven't"} grown in 3+ days`, link: "activity",
      detail: "Power hasn't changed, which usually means they haven't logged in.",
      members: names(flat.slice(0, 8), (m) => `${m.flatDays}d, ${fmt(m.power)}`) });

  const moves = ms.filter((m) => m.rankWas != null && m.rank != null && m.rank !== m.rankWas);
  if (moves.length)
    out.push({ tone: "info", title: `${moves.length} rank change${moves.length === 1 ? "" : "s"} ${span}`, link: "changes?type=rank",
      members: names(moves, (m) => `R${m.rankWas} → R${m.rank}`) });

  const now = d.aliases.at(-1), before = d.aliases.at(-2);
  if (now && before && now.from > d.base7) {
    const what = [now.abbr !== before.abbr && `tag [${before.abbr}] → [${now.abbr}]`,
      now.name !== before.name && `name ${before.name} → ${now.name}`].filter(Boolean).join(", ");
    out.push({ tone: "info", title: `Alliance renamed in game ${span}`, link: "changes?type=alliance",
      detail: `${what} on ${now.from}. Tracking follows the alliance's permanent id, so history carries on.` });
  }

  const renamed = ms.filter((m) => m.renamedFrom);
  if (renamed.length) {
    const theme = nameTheme(renamed.map((m) => [m.name, m.renamedFrom!]));
    out.push({ tone: "info", title: `${renamed.length} name change${renamed.length === 1 ? "" : "s"} ${span}`, link: "changes?type=name",
      detail: theme ? `${theme.count} of them added “${theme.text}” to their name, so it looks like an alliance-wide theme.` : undefined,
      members: names(renamed, (m) => `was ${m.renamedFrom}`) });
  }

  const tcUps = ms.filter((m) => (m.tc30 ?? 0) > 0);
  if (tcUps.length)
    out.push({ tone: "good", title: `${tcUps.length} Town Center upgrade${tcUps.length === 1 ? "" : "s"}`, link: "changes?type=tc",
      members: names(tcUps.sort((a, b) => (b.tc ?? 0) - (a.tc ?? 0)), (m) => `now TC${m.tc}`) });

  const fresh = ms.filter((m) => m.isNew);
  if (fresh.length || d.left7)
    out.push({ tone: "info", title: `Roster: +${fresh.length} joined, −${d.left7} left ${span}`, link: "changes?type=roster",
      members: [
        ...names(fresh, (m) => (m.returning ? "came back" : m.cameFrom && m.cameFrom !== NO_ALLIANCE ? `from ${m.cameFrom}` : `joined, ${fmt(m.power)}`)),
        ...d.left.filter((l) => l.lastSeen >= d.base7).map((l) => ({
          uid: l.uid, name: l.name, avatar: l.avatar,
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
    out.push({ tone: mine.rank === 1 ? "good" : "info", title: `#${mine.rank} in kingdom #${d.kid} by alliance power`, link: "/kingdom",
      detail: [parts.join(". "),
        myPct != null && avgPct != null ? `Grew ${myPct.toFixed(1)}% ${span} vs ${avgPct.toFixed(1)}% average for the top 10` : ""]
        .filter(Boolean).map((s) => s + ".").join(" ") });
  }

  out.push({ tone: "info", title: `Top 10 members hold ${(b.top10 * 100).toFixed(0)}% of power`, link: "growth",
    detail: `Top 5: ${(b.top5 * 100).toFixed(0)}%, top 20: ${(b.top20 * 100).toFixed(0)}%. Median member: ${fmt(b.median)}, average: ${fmt(b.mean)}.` });

  return out;
}

/** One alliance's daily snapshots and members, tracked (ours) or watched (another top alliance). */
type Source = {
  key: string; // our tag, or the watched alliance's current tag
  aid: number;
  snaps: SnapshotRow[]; // last of each tracking day, oldest first
  members: (ids: number[]) => Promise<Map<number, Map<number, MemberRow>>>;
  isHere: (p: Presence) => boolean;
  /** Alliance totals at every snapshot (hourly included) since `since`, oldest first. */
  totals: (since: string) => Promise<HourPoint[]>;
  /** Every snapshot (hourly included) of this alliance since `since`: uid, time, power. */
  hourly: (since: string) => Promise<{ uid: number; taken_at: string; power: number | null }[]>;
  cadence: "hourly" | "daily";
  asOf?: string; // looking back at a past day: skip what only makes sense for "now" (activity, last 48h)
};

const ACTIVITY_DAYS = 7;
const upTo = <T extends { taken_at: string }>(snaps: T[], asOf?: string) => (asOf ? snaps.filter((s) => day(s.taken_at) <= asOf) : snaps);

/** Last time each member's power changed between consecutive hourly snapshots, and the window watched. */
async function activity(src: Source, latestAt: string): Promise<{ from: string | null; changed: Map<number, string>; pulse: PulsePoint[] }> {
  return pulseOf(await src.hourly(new Date(t(latestAt) - ACTIVITY_DAYS * DAY).toISOString()));
}

/** Walk hourly rosters in order: members active per roster, and when each member's power last changed. */
export function pulseOf(rows: { uid: number; taken_at: string; power: number | null }[]): { from: string | null; changed: Map<number, string>; pulse: PulsePoint[] } {
  const changed = new Map<number, string>(), last = new Map<number, number | null>();
  let from: string | null = null;
  // Group by roster so each hour can be compared with the one before it.
  const bySnap = new Map<string, { uid: number; power: number | null }[]>();
  for (const r of rows) {
    const k = new Date(r.taken_at).toISOString();
    if (!bySnap.has(k)) bySnap.set(k, []);
    bySnap.get(k)!.push(r);
  }
  const pulse: PulsePoint[] = [];
  let prevAt: number | null = null;
  for (const at of [...bySnap.keys()].sort()) {
    from ??= at;
    let active = 0, of = 0;
    for (const r of bySnap.get(at)!) {
      if (last.has(r.uid)) {
        of++;
        if (last.get(r.uid) !== r.power) { active++; changed.set(r.uid, at); }
      }
      last.set(r.uid, r.power);
    }
    // A missed hour would lump two hours of changes together, so only count back-to-back rosters.
    // A roster where nobody changed at all is the API repeating its previous copy, not a quiet hour.
    if (prevAt != null && t(at) - prevAt <= 90 * 60_000 && active) pulse.push({ at, active, of });
    prevAt = t(at);
  }
  return { from, changed, pulse };
}

/** Pass `asOf` (a tracking day) to see the alliance as it was at the end of that day. */
export async function getDashboard(tag: string, asOf?: string): Promise<Dashboard | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const a = findAlliance(tag);
  if (!a) return null;
  return buildDashboard({
    key: a.tag, aid: a.aid, snaps: upTo(await dailySnapshots(a.tag), asOf), asOf, members: membersBySnapshot, cadence: "hourly",
    isHere: (p) => p.tag === a.tag,
    totals: async (since) => (await (await db()).query<HourPoint>(
      "SELECT taken_at AS at, alliance_power AS power, member_count AS count FROM roster.snapshots WHERE tag = $1 AND taken_at >= $2 ORDER BY taken_at",
      [a.tag, since])).rows,
    hourly: async (since) => (await (await db()).query<{ uid: number; taken_at: string; power: number | null }>(
      `SELECT m.uid, s.taken_at, m.power FROM roster.member_snapshots m JOIN roster.snapshots s ON s.id = m.snapshot_id
       WHERE s.tag = $1 AND s.taken_at >= $2`, [a.tag, since])).rows,
  });
}

/** Dashboard for one of the other top alliances (basic hourly rosters only, no profiles). */
export async function getWatchDashboard(aid: number, asOf?: string): Promise<Dashboard | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  if (!Number.isSafeInteger(aid) || TRACKED_AIDS.has(aid)) return null;
  const watch = upTo(await dailyWatchSnapshots(aid), asOf);
  if (!watch.length) return null;
  const key = watch.at(-1)!.abbr ?? String(aid);
  const snaps: SnapshotRow[] = watch.map((w) => ({
    id: w.id, taken_at: w.taken_at, kid: w.kid ?? KID, tag: key, kind: "roster", abbr: w.abbr, aid: w.aid, alliance_name: w.name,
    alliance_power: w.power, member_count: w.member_count, power_rank: w.power_rank, leader_name: w.leader_name,
    members_fresh: null, members_pending: null,
  }));
  const { rowCount: profiled } = await (await db()).query(
    `SELECT 1 FROM roster.watch_snapshots s WHERE s.aid = $1 AND s.kind = 'full'
       AND EXISTS (SELECT 1 FROM roster.watch_profiles p WHERE p.snapshot_id = s.id) LIMIT 1`, [aid]);
  const d = await buildDashboard({
    key, aid, snaps, asOf, members: watchMembersBySnapshot, isHere: (p) => !p.tag && p.aid === aid,
    // A full daily roster sits alongside the hourly ones for our top alliances; an opponent's has only those.
    cadence: watch.some((w) => w.kind === "hourly") && watch.at(-1)!.kind !== "daily" ? "hourly" : "daily",
    totals: async (since) => (await (await db()).query<HourPoint>(
      "SELECT taken_at AS at, power, member_count AS count FROM roster.watch_snapshots WHERE aid = $1 AND taken_at >= $2 ORDER BY taken_at",
      [aid, since])).rows,
    hourly: async (since) => (await (await db()).query<{ uid: number; taken_at: string; power: number | null }>(
      // Only hourly rosters say anything about when members were active.
      `SELECT m.uid, s.taken_at, m.power FROM roster.watch_members m JOIN roster.watch_snapshots s ON s.id = m.snapshot_id
       WHERE s.aid = $1 AND s.taken_at >= $2 AND s.kind = 'hourly'`, [aid, since])).rows,
  });
  return d && { ...d, profiled: !!profiled };
}

export async function watchMembersBySnapshot(ids: number[]): Promise<Map<number, Map<number, MemberRow>>> {
  const out = new Map<number, Map<number, MemberRow>>();
  if (!ids.length) return out;
  const rows = await withAvatars((await (await db()).query<MemberRow>(
    "SELECT *, NULL AS alliance_rank_label FROM roster.watch_members WHERE snapshot_id = ANY($1::bigint[])", [ids])).rows);
  for (const r of rows) {
    if (!out.has(r.snapshot_id)) out.set(r.snapshot_id, new Map());
    out.get(r.snapshot_id)!.set(r.uid, r);
  }
  return out;
}

async function buildDashboard(src: Source): Promise<Dashboard | null> {
  const { snaps, isHere } = src;
  if (!snaps.length) return null;
  const latest = snaps[snaps.length - 1];
  const first = snaps[0];
  const now = t(latest.taken_at);
  const [b1, b7, b30] = [1, 7, 30].map((d) => baseline(snaps, now, d));
  // Everyone in this alliance in the last 30 days: the current roster and who left.
  const recent = snaps.filter((s) => t(s.taken_at) >= now - 30 * DAY);
  const mem = await src.members([...new Set([latest.id, ...recent.map((s) => s.id)])]);
  const cur = mem.get(latest.id) ?? new Map<number, MemberRow>();
  // Whereabouts across every roster we keep and the away lookups, so a member's numbers carry on
  // when they switch alliance or leave and come back.
  const [P, act, hourly] = await Promise.all([
    presence([...new Set([...mem.values()].flatMap((m) => [...m.keys()]))]),
    src.asOf ? { from: null, changed: new Map<number, string>(), pulse: [] } : activity(src, latest.taken_at),
    src.asOf ? [] : src.totals(new Date(now - 2 * DAY).toISOString()),
  ]);
  // Activity needs a few hours of hourly rosters before "no change" means anything.
  const watchedHours = act.from ? (now - t(act.from)) / 3_600_000 : 0;
  const at = (uid: number, d: string) => P.by.get(uid)?.get(d);
  const firstDay = day(first.taken_at), latestDay = day(latest.taken_at), day7 = day(b7.taken_at);
  const days = [...new Set(snaps.map((s) => day(s.taken_at)))];

  const isHereOn = (uid: number, d: string) => { const p = at(uid, d); return !!p && isHere(p); };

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
    while (i > 0 && isHereOn(m.uid, days[i - 1])) i--;
    const joined = days[i] ?? latestDay;
    const before = i > 0 ? at(m.uid, days[i - 1]) : undefined;
    const fromStart = joined === firstDay;
    const returning = !fromStart && days.slice(0, i).some((d) => isHereOn(m.uid, d));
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
      rankWas: old7 && isHere(old7) ? old7.rank : null,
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
      ...(() => {
        const c = act.changed.get(m.uid);
        if (c) return { idleHours: (now - t(c)) / 3_600_000, idleAtLeast: false };
        return watchedHours >= 6 ? { idleHours: watchedHours, idleAtLeast: true } : { idleHours: null, idleAtLeast: false };
      })(),
      ...growth(history.slice(-90)),
    };
  });

  // Members seen here in the last 30 days who aren't in the latest roster, and where they are now.
  const gone = new Map<number, Departed>();
  const past = recent.flatMap((s) => [...(mem.get(s.id)?.values() ?? [])]);
  const snapDay = new Map(recent.map((s) => [s.id, day(s.taken_at)]));
  for (const m of past) {
    if (cur.has(m.uid)) continue;
    const seenDay = snapDay.get(m.snapshot_id)!;
    if ((gone.get(m.uid)?.lastSeen ?? "") > seenDay) continue;
    const latestSeen = [...(P.by.get(m.uid)?.values() ?? [])].sort((a, b) => t(b.at) - t(a.at))[0];
    const elsewhere = latestSeen && !isHere(latestSeen) ? latestSeen : undefined;
    gone.set(m.uid, {
      uid: m.uid, name: m.nick_name ?? String(m.uid), gid: m.governor_id, avatar: avatarSrc(m.avatar_url),
      power: m.power, lastSeen: seenDay,
      nowIn: elsewhere?.tag ?? null, nowOutside: elsewhere?.outside ?? null, powerNow: elsewhere?.power ?? null,
      nowAid: elsewhere?.aid ?? null,
    });
  }
  const left = [...gone.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));

  // Kingdom board: match tracked alliances by id (tags change; the board can lag behind a rename),
  // and show their current name from their own latest snapshot.
  const { rows: trackedNow } = await (await db()).query<SnapshotRow>(
    "SELECT DISTINCT ON (tag) * FROM roster.snapshots ORDER BY tag, taken_at DESC");
  // The board is stored with the home alliance's snapshots.
  const home = src.aid === HOME.aid ? snaps : await dailySnapshots(HOME.tag);
  const hLatest = home.at(-1), hB7 = hLatest ? baseline(home, t(hLatest.taken_at), 7) : undefined;
  const { rows: boardRows } = hLatest ? await (await db()).query<BoardRow>(
    "SELECT * FROM roster.kingdom_alliances WHERE snapshot_id = ANY($1::bigint[]) ORDER BY rank", [[hLatest.id, hB7!.id]])
    : { rows: [] as BoardRow[] };
  const then = new Map(boardRows.filter((r) => hB7!.id !== hLatest!.id && r.snapshot_id === hB7!.id).map((r) => [r.aid, r]));
  const board: BoardStat[] = boardRows.filter((r) => r.snapshot_id === hLatest!.id).map((r) => {
    const old = then.get(r.aid);
    const tracked = ALLIANCES.find((a) => a.aid === r.aid);
    return {
      rank: r.rank, abbr: tracked?.tag ?? r.abbr,
      name: (tracked && trackedNow.find((s) => s.tag === tracked.tag)?.alliance_name) || r.name, score: r.score,
      d7: old && r.score != null && old.score != null ? r.score - old.score : null,
      rankWas: old?.rank ?? null,
      ours: r.aid === src.aid,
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
    tag: latest.tag, aid: latest.aid, kid: latest.kid, name: latest.alliance_name, abbr: latest.abbr, aliases, hourly, pulse: act.pulse, cadence: src.cadence,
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
  outside: string | null; // away from the tracked alliances: where we saw them ("no alliance" = none)
  aid: number | null; // that day's alliance id, for linking to another top alliance's page
};
export type MemberHistory = {
  uid: number; gid: number | null; name: string; avatar: string | null;
  current: MemberRow | null; // null if they're in no tracked alliance now
  currentTag: string | null;
  allianceRankByPower: number | null; allianceSize: number;
  away: { where: string; aid: number | null; power: number | null; date: string } | null; // latest sighting outside, if not in one now
  kingdom: number | null; // set when that latest sighting was in another kingdom (a neighbour or KvK opponent)
  names: NameRun[]; // every name they've gone by, oldest first
  history: MemberHistoryPoint[];
};

/**
 * One member's daily history across the tracked alliances, with days away filled in from the
 * lookups made while they weren't in either (so leaving, switching and coming back don't break it).
 */
export async function getMemberHistory(uid: number): Promise<MemberHistory | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  if (!Number.isSafeInteger(uid)) return null;
  const { days, snaps, by } = await presence([uid], { lookups: true });
  const mine = by.get(uid);
  if (!mine?.size) return null; // never seen in any roster we keep
  const known = [...mine.keys()].sort();
  const history: MemberHistoryPoint[] = [...new Set([...days, ...known])].sort().filter((d) => d >= known[0]).map((d) => {
    const p = mine.get(d);
    return {
      date: d, power: p?.power ?? null, tc: p?.tc ?? null, kills: p?.kills ?? null,
      rank: p?.tag ? p.rank : null, inAlliance: !!p?.tag, tag: p?.tag ?? null, outside: p?.outside ?? null,
      aid: p?.aid ?? null,
    };
  });
  const last = [...mine.values()].sort((a, b) => t(b.at) - t(a.at))[0];
  const lastIn = [...mine.values()].filter((p) => p.tag).sort((a, b) => t(b.at) - t(a.at))[0];

  // Are they in the latest roster of the tracked alliance they were last seen in?
  const latestOfTag = lastIn ? snaps.filter((s) => s.tag === lastIn.tag).at(-1) : undefined;
  const roster = latestOfTag
    ? [...((await membersBySnapshot([latestOfTag.id])).get(latestOfTag.id)?.values() ?? [])].sort((a, b) => (b.power ?? 0) - (a.power ?? 0))
    : [];
  const idx = roster.findIndex((m) => m.uid === uid);
  return {
    uid, gid: last.gid ?? lastIn?.gid ?? null, name: last.name ?? lastIn?.name ?? String(uid),
    avatar: avatarSrc(last.avatar ?? lastIn?.avatar ?? null),
    current: idx >= 0 ? roster[idx] : null,
    currentTag: idx >= 0 ? lastIn!.tag : null,
    allianceRankByPower: idx >= 0 ? idx + 1 : null, allianceSize: roster.length,
    names: nameRuns(mine),
    away: idx < 0 && last.outside ? { where: last.outside, aid: last.aid, power: last.power, date: day(last.at) } : null,
    kingdom: idx < 0 && last.kid != null && last.kid !== KID ? last.kid : null,
    history,
  };
}

export { findAlliance };
