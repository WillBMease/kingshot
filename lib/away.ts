// Follow members who left the tracked alliances: look each one up by id (one API request each) and
// store where they are now in roster.outside_snapshots, so their history carries on while they're away.
// Called by scripts/snapshot.ts after the rosters.
import type pg from "pg";
import { ALLIANCES } from "./config.ts";
import { dayKey } from "./days.ts";
import { apiGet } from "./mightpulse.ts";
import { saveAvatars } from "./avatars.ts";
import { lookupsScrambled } from "./guard.ts";

const int = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nextMinute = () => sleep(61_000 - (Date.now() % 60_000));

type ApiPlayer = {
  uid?: number; governor_id?: number | null; fid?: number | null; nick_name?: string | null; kid?: number | null;
  power?: number | null; town_center_level?: number | null; kills?: number | null; avatar_url?: string | null;
  alliance?: { aid?: number | null; abbr?: string | null; name?: string | null; rank?: number | null } | null;
};
type ApiPlayers = { players?: { ok?: boolean; uid?: number; player?: ApiPlayer }[]; pending?: unknown[] };

const AWAY_DAYS = 60;

/**
 * Look up members who were in a tracked alliance in the last AWAY_DAYS days but aren't in any tracked
 * roster today, and store where they are now. Runs only once every tracked alliance has today's
 * snapshot (otherwise "missing" just means "not collected yet"), and skips anyone already looked up
 * today, so retries cost nothing extra.
 */
export async function trackAway(pool: pg.Pool, { force = false } = {}): Promise<string> {
  const today = dayKey(new Date());
  const { rows: latest } = await pool.query<{ id: number; tag: string; taken_at: string }>(
    "SELECT DISTINCT ON (tag) id, tag, taken_at FROM roster.snapshots ORDER BY tag, taken_at DESC");
  const done = ALLIANCES.every((a) => latest.some((s) => s.tag === a.tag && dayKey(s.taken_at) === today));
  if (!done && !force) return "away members: waiting for every alliance's snapshot today";

  const since = new Date(Date.now() - AWAY_DAYS * 86_400_000).toISOString();
  const { rows } = await pool.query<{ uid: number }>(
    `SELECT DISTINCT m.uid FROM roster.member_snapshots m JOIN roster.snapshots s ON s.id = m.snapshot_id
     WHERE s.taken_at >= $1
       AND m.uid NOT IN (SELECT uid FROM roster.member_snapshots WHERE snapshot_id = ANY($2::bigint[]))`,
    [since, latest.map((s) => s.id)]);
  const { rows: recent } = await pool.query<{ uid: number; taken_at: string }>(
    "SELECT uid, taken_at FROM roster.outside_snapshots WHERE taken_at >= $1", [new Date(Date.now() - 2 * 86_400_000).toISOString()]);
  const already = new Set(recent.filter((r) => dayKey(r.taken_at) === today).map((r) => r.uid));
  // Anyone in another top alliance's roster today is already accounted for, at no cost.
  const { rows: watched } = await pool.query<{ uid: number; taken_at: string }>(
    `SELECT m.uid, s.taken_at FROM roster.watch_members m JOIN roster.watch_snapshots s ON s.id = m.snapshot_id
     WHERE s.taken_at >= $1`, [new Date(Date.now() - 2 * 86_400_000).toISOString()]);
  for (const w of watched) if (dayKey(w.taken_at) === today) already.add(w.uid);
  const todo = rows.map((r) => r.uid).filter((u) => !already.has(u));
  if (!todo.length) return `away members: none to look up (${rows.length} already done today)`;

  let stored = 0, missing = 0;
  for (let i = 0; i < todo.length; i += 50) {
    await nextMinute(); // the roster calls use up the minute's allowance
    const batch = todo.slice(i, i + 50);
    let { data } = await apiGet<ApiPlayers>(`/players?ids=${batch.join(",")}&id_type=uid&include=base`);
    if (data.pending?.length) { // not cached yet: give the API a minute and ask again
      await nextMinute();
      ({ data } = await apiGet<ApiPlayers>(`/players?ids=${batch.join(",")}&id_type=uid&include=base`));
    }
    const found = (data.players ?? []).filter((p) => p.ok !== false && p.player && int(p.player.uid ?? p.uid) != null);
    missing += batch.length - found.length;
    if (!found.length) continue;
    const now = new Date();
    now.setMilliseconds(0);
    const ps = found.map((p) => ({ ...p.player!, uid: p.player!.uid ?? p.uid }));
    if (await lookupsScrambled(pool, ps)) throw new Error("MightPulse is serving scrambled data, not stored");
    await pool.query(
      `INSERT INTO roster.outside_snapshots (taken_at, uid, governor_id, nick_name, power, town_center_level, kills,
         avatar_url, kid, aid, alliance_abbr, alliance_name, alliance_rank)
       SELECT $1, * FROM unnest($2::bigint[], $3::bigint[], $4::text[], $5::bigint[], $6::int[], $7::bigint[],
         $8::text[], $9::int[], $10::bigint[], $11::text[], $12::text[], $13::int[])
       ON CONFLICT (uid, taken_at) DO NOTHING`,
      [now.toISOString(), ps.map((p) => int(p.uid)), ps.map((p) => int(p.governor_id ?? p.fid)), ps.map((p) => p.nick_name ?? null),
        ps.map((p) => int(p.power)), ps.map((p) => int(p.town_center_level)), ps.map((p) => int(p.kills)),
        ps.map(() => null), ps.map((p) => int(p.kid)), ps.map((p) => int(p.alliance?.aid) || null),
        ps.map((p) => p.alliance?.abbr || null), ps.map((p) => p.alliance?.name || null), ps.map((p) => int(p.alliance?.rank))]);
    await saveAvatars(pool, ps.map((p) => ({ uid: int(p.uid), avatar_url: p.avatar_url })));
    stored += found.length;
  }
  return `away members: looked up ${stored}${missing ? `, ${missing} not found` : ""}`;
}
