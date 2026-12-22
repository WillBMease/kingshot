// Fetch and store the daily power breakdown of our alliances' members (see lib/power.ts).
import type pg from "pg";
import { int, isoTime } from "./collect.ts";
import { ALLIANCES } from "./config.ts";
import { dayKey } from "./days.ts";
import { apiGet } from "./mightpulse.ts";
import { PARTS } from "./powerParts.ts";

type Stat = { value?: number | null; rank?: number | null } | null;
type ApiStats = { updated_at?: number | null } & Partial<Record<(typeof PARTS)[number]["api"], Stat>>;
export type StatsMember = { uid?: number; refresh?: string; stats?: ApiStats | null };
type ApiAllianceStats = { members?: StatsMember[] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nextMinute = () => sleep(61_000 - (Date.now() % 60_000));
const waiting = (m: StatsMember) => !m.stats || m.refresh === "queued" || m.refresh === "running";

/**
 * One alliance's stats. The API answers from its stored copy and queues updates, so ask again while
 * some are still queued: a repeat of the same call within 10 minutes is free.
 */
async function fetchStats(aid: number, pause: () => Promise<unknown>): Promise<StatsMember[]> {
  let members: StatsMember[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await pause();
    const { data } = await apiGet<ApiAllianceStats>(`/alliances/${aid}/stats?wait=60`);
    members = data.members ?? [];
    if (!members.some(waiting)) break;
  }
  return members;
}

/**
 * Store readings under the tracking day the API measured them on, not the day we asked, so an old copy
 * never looks like a day in which nothing changed. Returns how many are from `today`.
 */
export async function storeStats(pool: pg.Pool, members: StatsMember[], today: string): Promise<number> {
  const rows = members.flatMap((m) => {
    const uid = int(m.uid), at = isoTime(m.stats?.updated_at);
    if (uid == null || !m.stats || !at) return [];
    const parts = PARTS.map((p) => m.stats![p.api] ?? null);
    if (parts.every((p) => p?.value == null)) return [];
    return [{ uid, at, day: dayKey(at), values: parts.map((p) => int(p?.value)), ranks: parts.map((p) => int(p?.rank)) }];
  });
  if (!rows.length) return 0;
  const cols = PARTS.map((p) => p.key);
  await pool.query(
    `INSERT INTO roster.power_parts (uid, day, at, ranks, ${cols.join(", ")})
     SELECT uid, day, at, ranks::int[], ${cols.join(", ")}
     FROM unnest($1::bigint[], $2::date[], $3::timestamptz[], $4::text[], ${cols.map((_, i) => `$${i + 5}::bigint[]`).join(", ")})
       AS t(uid, day, at, ranks, ${cols.join(", ")})
     ON CONFLICT (uid, day) DO UPDATE SET at = excluded.at, ranks = excluded.ranks,
       ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}
     WHERE excluded.at > roster.power_parts.at`,
    [rows.map((r) => r.uid), rows.map((r) => r.day), rows.map((r) => r.at),
      rows.map((r) => `{${r.ranks.map((x) => x ?? "NULL").join(",")}}`),
      ...cols.map((_, i) => rows.map((r) => r.values[i]))]);
  return rows.filter((r) => r.day === today).length;
}

/** True once at least 90% of the alliance's newest roster has a reading for the day. */
async function done(pool: pg.Pool, tag: string, day: string): Promise<boolean> {
  const { rows: [r] } = await pool.query<{ members: number; have: number }>(
    `SELECT count(*)::int AS members, count(p.uid)::int AS have
     FROM roster.member_snapshots m LEFT JOIN roster.power_parts p ON p.uid = m.uid AND p.day = $2
     WHERE m.snapshot_id = (SELECT id FROM roster.snapshots WHERE tag = $1 ORDER BY taken_at DESC LIMIT 1)`, [tag, day]);
  return r.members > 0 && r.have >= r.members * 0.9;
}

/**
 * True when the parts are far from the power in the newest roster for over a quarter of the members.
 * They normally add up exactly; MightPulse has served random values before (lib/guard.ts).
 */
export async function partsScrambled(pool: pg.Pool, tag: string, members: StatsMember[]): Promise<boolean> {
  const { rows } = await pool.query<{ uid: number; power: number | null }>(
    `SELECT uid, power FROM roster.member_snapshots
     WHERE snapshot_id = (SELECT id FROM roster.snapshots WHERE tag = $1 ORDER BY taken_at DESC LIMIT 1)`, [tag]);
  const power = new Map(rows.map((r) => [r.uid, r.power]));
  let shared = 0, off = 0;
  for (const m of members) {
    const p = power.get(int(m.uid) ?? -1);
    const sum = PARTS.reduce((n, x) => n + (int(m.stats?.[x.api]?.value) ?? 0), 0);
    if (!p || !sum) continue;
    shared++;
    if (Math.abs(sum - p) > p * 0.2) off++;
  }
  return off > shared / 4;
}

export async function collectPower(pool: pg.Pool, { force = false, pause = nextMinute }: { force?: boolean; pause?: () => Promise<unknown> } = {}):
Promise<{ ok: boolean; message: string }> {
  const today = dayKey(new Date());
  const out: string[] = [];
  let ok = true, called = false;
  for (const a of ALLIANCES) {
    if (!force && await done(pool, a.tag, today)) { out.push(`${a.tag} already done`); continue; }
    try {
      if (called) await pause(); // an alliance call uses up the rest of the minute's allowance
      called = true;
      const members = await fetchStats(a.aid, pause);
      if (!members.length) throw new Error("no members in the API response");
      if (await partsScrambled(pool, a.tag, members)) throw new Error("the parts don't add up to the members' power (scrambled data), not stored");
      const fresh = await storeStats(pool, members, today);
      if (fresh < members.length / 2) ok = false; // the next retry tries again
      out.push(`${a.tag} ${fresh} of ${members.length} members${fresh < members.length / 2 ? " (FAILED: most not updated today)" : ""}`);
    } catch (err) {
      ok = false;
      out.push(`${a.tag} FAILED, ${err instanceof Error ? err.message : err}`);
    }
  }
  return { ok, message: `power breakdown: ${out.join("; ")}` };
}
