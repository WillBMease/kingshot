// Views over kingdom event leaderboards and KvK prep rankings.
import { db, type MemberRow } from "./db.ts";
import { ALLIANCES, KID, tagOfAid } from "./config.ts";
import { avatarSrc } from "./format.ts";

const TRACKED = new Set(ALLIANCES.map((a) => a.tag));

export type EventMeta = {
  eventId: string; slug: string; dateKey: string; name: string; title: string; short: string;
  beginAt: string | null; endAt: string | null; status: string | null;
  capturedAt: string | null; minutesBeforeEnd: number | null; isFinal: boolean | null; note: string | null;
  board: string | null; cutoff: number | null; allListed: boolean | null; rowCount: number;
};

type EventDbRow = {
  event_id: string; slug: string; name: string | null; title: string | null; begin_at: string | null; end_at: string | null;
  status: string | null; captured_at: string | null; minutes_before_end: number | null; is_final: boolean | null; note: string | null;
  board: string | null; cutoff: number | null; all_listed: boolean | null; row_count: number | null;
};

const MONTH = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
function shortLabel(name: string, begin: string | null, end: string | null) {
  if (!begin) return name;
  const lastDay = end ? new Date(new Date(end).getTime() - 1).toISOString() : begin; // end is exclusive midnight
  const a = MONTH(begin), b = MONTH(lastDay);
  return `${name} · ${a === b ? a : a.split(" ")[0] === b.split(" ")[0] ? `${a}–${b.split(" ")[1]}` : `${a} – ${b}`}`;
}

// The main board of each event: "overall" when there is one, otherwise the first player board.
const MAIN_BOARD = `
  SELECT DISTINCT ON (event_id) event_id, board, cutoff, all_listed, row_count FROM roster.event_boards
  WHERE type IS DISTINCT FROM 'kingdoms'
  ORDER BY event_id, (board = 'overall') DESC, board`;

function toMeta(r: EventDbRow): EventMeta {
  const [slug, dateKey] = r.event_id.split(":");
  const name = r.name ?? slug;
  return {
    eventId: r.event_id, slug, dateKey, name, title: r.title ?? name, short: shortLabel(name, r.begin_at, r.end_at),
    beginAt: r.begin_at, endAt: r.end_at, status: r.status, capturedAt: r.captured_at,
    minutesBeforeEnd: r.minutes_before_end, isFinal: r.is_final, note: r.note,
    board: r.board, cutoff: r.cutoff, allListed: r.all_listed, rowCount: r.row_count ?? 0,
  };
}

/** Stored events for the kingdom, newest first. */
export async function listEvents(limit = 50): Promise<EventMeta[]> {
  const { rows } = await (await db()).query<EventDbRow>(
    `SELECT e.*, b.board, b.cutoff, b.all_listed, b.row_count FROM roster.events e
     LEFT JOIN (${MAIN_BOARD}) b USING (event_id)
     WHERE e.kid = $1 ORDER BY e.end_at DESC NULLS LAST LIMIT $2`, [KID, limit]);
  return rows.map(toMeta);
}

/**
 * Which tracked alliance each player was in around a given time, from our own snapshots (closest
 * snapshot of each alliance within 3 days). Null when we have no snapshots that close.
 */
async function trackedMembershipAt(iso: string | null): Promise<Map<number, string> | null> {
  if (!iso) return null;
  const pool = await db();
  const { rows: snaps } = await pool.query<{ id: number; tag: string }>(
    `SELECT DISTINCT ON (tag) id, tag FROM roster.snapshots
     WHERE taken_at BETWEEN $1::timestamptz - interval '3 days' AND $1::timestamptz + interval '3 days'
     ORDER BY tag, abs(extract(epoch FROM taken_at - $1::timestamptz))`, [iso]);
  if (!snaps.length) return null;
  const { rows } = await pool.query<Pick<MemberRow, "uid" | "snapshot_id">>(
    "SELECT uid, snapshot_id FROM roster.member_snapshots WHERE snapshot_id = ANY($1::bigint[])", [snaps.map((s) => s.id)]);
  const tagOf = new Map(snaps.map((s) => [s.id, s.tag]));
  return new Map(rows.map((r) => [r.uid, tagOf.get(r.snapshot_id)!]));
}

export type EventRowView = {
  rank: number; score: number | null; uid: number | null; name: string; abbr: string | null; tracked: boolean;
};
export type AllianceShare = { abbr: string; players: number; score: number; best: number; tracked: boolean };
export type EventDetail = EventMeta & {
  /** "event": from our snapshots around the event. "now": the alliance players are in today (no snapshots back then). */
  allianceBasis: "event" | "now";
  rows: EventRowView[];
  alliances: AllianceShare[];
  boards: { board: string; name: string | null; type: string | null }[];
};

/** One event's main board with each player's alliance, plus the per-alliance breakdown. */
export async function getEvent(eventId: string): Promise<EventDetail | null> {
  const pool = await db();
  const { rows: [e] } = await pool.query<EventDbRow>(
    `SELECT e.*, b.board, b.cutoff, b.all_listed, b.row_count FROM roster.events e
     LEFT JOIN (${MAIN_BOARD}) b USING (event_id) WHERE e.event_id = $1`, [eventId]);
  if (!e) return null;
  const meta = toMeta(e);
  const { rows } = await pool.query<{ rank: number; score: number | null; uid: number | null; nick_name: string | null; cur_aid: number | null; cur_abbr: string | null }>(
    "SELECT rank, score, uid, nick_name, cur_aid, cur_abbr FROM roster.event_rows WHERE event_id = $1 AND board = $2 ORDER BY rank",
    [eventId, meta.board]);
  const { rows: boards } = await pool.query<{ board: string; name: string | null; type: string | null }>(
    "SELECT board, name, type FROM roster.event_boards WHERE event_id = $1 ORDER BY (board = 'overall') DESC, board", [eventId]);

  const at = await trackedMembershipAt(meta.capturedAt ?? meta.endAt);
  const view: EventRowView[] = rows.map((r) => {
    // Our snapshots say who was in a tracked alliance at the time. Anyone else: their alliance today,
    // except a "today IXO/FLO" player who wasn't in our snapshots then (they joined later): unknown.
    const then = r.uid != null ? at?.get(r.uid) : undefined;
    // Tracked alliances are matched by id, so a joke tag change (IXO → BRB) still counts as IXO.
    const curTag = tagOfAid(r.cur_aid);
    const abbr = then ?? (at && curTag ? "?" : curTag ?? r.cur_abbr);
    return { rank: r.rank, score: r.score, uid: r.uid, name: r.nick_name ?? String(r.uid ?? "?"), abbr, tracked: !!abbr && TRACKED.has(abbr) };
  });
  const by = new Map<string, AllianceShare>();
  for (const r of view) {
    const k = r.abbr ?? "No alliance";
    const a = by.get(k) ?? { abbr: k, players: 0, score: 0, best: r.rank, tracked: r.tracked };
    a.players++;
    a.score += r.score ?? 0;
    a.best = Math.min(a.best, r.rank);
    by.set(k, a);
  }
  return {
    ...meta, allianceBasis: at ? "event" : "now", rows: view, boards,
    alliances: [...by.values()].sort((a, b) => b.score - a.score),
  };
}

export type MemberEventEntry = { eventId: string; short: string; rank: number; score: number | null; cutoff: number | null };

/** Scores per uid on the main board of the given events. */
export async function eventScores(eventIds: string[], uids: number[]): Promise<Map<number, Map<string, { rank: number; score: number | null }>>> {
  const out = new Map<number, Map<string, { rank: number; score: number | null }>>();
  if (!eventIds.length || !uids.length) return out;
  const { rows } = await (await db()).query<{ uid: number; event_id: string; rank: number; score: number | null }>(
    `SELECT r.uid, r.event_id, r.rank, r.score FROM roster.event_rows r
     JOIN (${MAIN_BOARD}) b ON b.event_id = r.event_id AND b.board = r.board
     WHERE r.event_id = ANY($1::text[]) AND r.uid = ANY($2::bigint[])`, [eventIds, uids]);
  for (const r of rows) {
    const m = out.get(r.uid) ?? new Map();
    m.set(r.event_id, { rank: r.rank, score: r.score });
    out.set(r.uid, m);
  }
  return out;
}

// ---------- KvK ----------

export type KvkDay = { day: number; name: string; status: string | null; ours: number | null; theirs: number | null; beginAt: string | null; endAt: string | null };
export type KvkRankRow = {
  entity: number; rank: number | null; pairRank: number | null; score: number | null; power: number | null;
  name: string; kid: number | null; abbr: string | null; avatar: string | null; ours: boolean; tracked: boolean;
};
export type KvkPhase = { phase: string; label: string; final: boolean; cutoff: number | null; updatedAt: string | null };
export type Kvk = {
  season: number; opponent: number | null; stage: string | null; bye: boolean; updatedAt: string;
  score: number | null; opponentScore: number | null;
  days: KvkDay[];
  phases: KvkPhase[];
  players: Map<string, KvkRankRow[]>;   // by phase
  alliances: Map<string, KvkRankRow[]>; // by phase
};

const phaseLabel = (p: string) => (p === "overall" ? "Overall" : `Day ${["I", "II", "III", "IV", "V"][Number(p.slice(4)) - 1] ?? p.slice(4)}`);

/** The latest KvK season we stored for this kingdom, or null if none (no matchup yet). */
export async function getKvk(): Promise<Kvk | null> {
  const pool = await db();
  const { rows: [m] } = await pool.query<{ season: number; opponent: number | null; stage: string | null; bye: boolean | null; score: number | null; opponent_score: number | null; updated_at: string }>(
    "SELECT * FROM roster.kvk_matchups WHERE kid = $1 ORDER BY season DESC LIMIT 1", [KID]);
  if (!m) return null;
  const { rows: days } = await pool.query<{ day: number; name: string | null; status: string | null; kingdom_score: number | null; opponent_score: number | null; begin_at: string | null; end_at: string | null }>(
    "SELECT * FROM roster.kvk_days WHERE season = $1 AND kid = $2 ORDER BY day", [m.season, KID]);
  const { rows: ranks } = await pool.query<{ type: string; phase: string; entity: number; rank: number | null; pair_rank: number | null; score: number | null; power: number | null; nick_name: string | null; row_kid: number | null; aid: number | null; abbr: string | null; name: string | null; avatar_url: string | null; final: boolean | null; updated_at: string | null }>(
    "SELECT * FROM roster.kvk_ranks WHERE season = $1 AND kid = $2 ORDER BY phase, type, rank", [m.season, KID]);

  const players = new Map<string, KvkRankRow[]>(), alliances = new Map<string, KvkRankRow[]>();
  const phaseInfo = new Map<string, KvkPhase>();
  for (const r of ranks) {
    const row: KvkRankRow = {
      entity: r.entity, rank: r.rank, pairRank: r.pair_rank, score: r.score, power: r.power,
      name: (r.type === "players" ? r.nick_name : r.name) ?? String(r.entity), kid: r.row_kid,
      abbr: (r.row_kid === KID ? tagOfAid(r.type === "alliances" ? r.entity : r.aid) : undefined) ?? r.abbr,
      avatar: avatarSrc(r.avatar_url), ours: r.row_kid === KID,
      tracked: r.row_kid === KID && !!tagOfAid(r.type === "alliances" ? r.entity : r.aid),
    };
    const target = r.type === "players" ? players : alliances;
    target.set(r.phase, [...(target.get(r.phase) ?? []), row]);
    if (r.type === "players") {
      const p = phaseInfo.get(r.phase) ?? { phase: r.phase, label: phaseLabel(r.phase), final: !!r.final, cutoff: null, updatedAt: r.updated_at };
      phaseInfo.set(r.phase, p);
    }
  }
  // The board holds the top 100 across both kingdoms; when full, anyone missing scored below the 100th.
  for (const [phase, rows] of players) {
    const p = phaseInfo.get(phase)!;
    p.cutoff = rows.length >= 100 ? Math.min(...rows.map((r) => r.score ?? Infinity)) : null;
  }
  const order = (p: string) => (p === "overall" ? 0 : Number(p.slice(4)));
  return {
    season: m.season, opponent: m.opponent, stage: m.stage, bye: !!m.bye, updatedAt: m.updated_at,
    score: m.score, opponentScore: m.opponent_score,
    days: days.map((d) => ({ day: d.day, name: d.name ?? String(d.day), status: d.status, ours: d.kingdom_score, theirs: d.opponent_score, beginAt: d.begin_at, endAt: d.end_at })),
    phases: [...phaseInfo.values()].sort((a, b) => order(a.phase) - order(b.phase)),
    players, alliances,
  };
}

/** One member's event placements and KvK prep points, newest first. */
export async function getMemberActivity(uid: number): Promise<{
  events: (MemberEventEntry & { title: string })[];
  kvk: { season: number; phase: string; label: string; rank: number | null; score: number | null; final: boolean }[];
}> {
  const pool = await db();
  const { rows: ev } = await pool.query<EventDbRow & { rank: number; score: number | null }>(
    `SELECT e.*, b.board, b.cutoff, b.all_listed, b.row_count, r.rank, r.score FROM roster.event_rows r
     JOIN (${MAIN_BOARD}) b ON b.event_id = r.event_id AND b.board = r.board
     JOIN roster.events e ON e.event_id = r.event_id
     WHERE r.uid = $1 ORDER BY e.end_at DESC`, [uid]);
  const { rows: kv } = await pool.query<{ season: number; phase: string; rank: number | null; score: number | null; final: boolean | null }>(
    `SELECT season, phase, rank, score, final FROM roster.kvk_ranks WHERE type = 'players' AND entity = $1
     ORDER BY season DESC, phase`, [uid]);
  return {
    events: ev.map((r) => { const m = toMeta(r); return { eventId: m.eventId, short: m.short, title: m.title, rank: r.rank, score: r.score, cutoff: m.cutoff }; }),
    kvk: kv.map((k) => ({ season: k.season, phase: k.phase, label: phaseLabel(k.phase), rank: k.rank, score: k.score, final: !!k.final })),
  };
}

/** The four event types MightPulse publishes boards for, as the calendar and the boards name them. */
export const BOARD_TYPES = ["Officer Project", "Armament Competition", "All Out", "Strongest Governor"] as const;

export type BoardStatus = {
  name: (typeof BOARD_TYPES)[number];
  last: { href: string; short: string } | null;         // newest stored board of this type
  running: { endAt: string } | null;                     // on the calendar now
  awaiting: { endAt: string } | null;                    // ended in the last 3 days with no board stored yet
  next: { beginAt: string; endAt: string } | null;       // next on the calendar
};

/**
 * Where each board type stands: the newest stored board and what the in-game calendar says about the
 * next one. Explains quiet stretches (only one type may run for weeks).
 */
export async function getBoardTracker(): Promise<BoardStatus[]> {
  const pool = await db();
  const [{ rows: last }, { rows: cal }] = await Promise.all([
    pool.query<EventDbRow>(
      `SELECT DISTINCT ON (lower(name)) * FROM roster.events WHERE kid = $1 AND name IS NOT NULL
       ORDER BY lower(name), end_at DESC NULLS LAST`, [KID]),
    pool.query<{ name: string; begin_at: string; end_at: string; stored: boolean }>(
      `SELECT c.name, c.begin_at, c.end_at, EXISTS (
         SELECT 1 FROM roster.events e WHERE e.kid = c.kid AND lower(e.name) = lower(c.name)
           AND e.begin_at >= c.begin_at - interval '1 day' AND e.begin_at < c.end_at) AS stored
       FROM roster.calendar c
       WHERE c.kid = $1 AND lower(c.name) = ANY($2::text[]) AND c.end_at > now() - interval '3 days'
       ORDER BY c.begin_at`, [KID, BOARD_TYPES.map((t) => t.toLowerCase())]),
  ]);
  const now = Date.now();
  const iso = (s: string) => new Date(s).toISOString();
  return BOARD_TYPES.map((name) => {
    const key = name.toLowerCase();
    const l = last.find((r) => r.name?.toLowerCase() === key);
    const mine = cal.filter((c) => c.name.toLowerCase() === key);
    const running = mine.find((c) => Date.parse(c.begin_at) <= now && Date.parse(c.end_at) > now);
    const awaiting = mine.filter((c) => Date.parse(c.end_at) <= now && !c.stored).at(-1);
    const next = mine.find((c) => Date.parse(c.begin_at) > now);
    const m = l ? toMeta(l) : null;
    return {
      name,
      last: m ? { href: `/events/${m.slug}/${m.dateKey}`, short: m.short } : null,
      running: running ? { endAt: iso(running.end_at) } : null,
      awaiting: awaiting ? { endAt: iso(awaiting.end_at) } : null,
      next: next ? { beginAt: iso(next.begin_at), endAt: iso(next.end_at) } : null,
    };
  });
}
