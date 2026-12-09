// Full daily rosters (heroes, governor gear, troops, ranks for every member) of alliances other than
// ours: our kingdom's other top alliances (scripts/snapshot.ts) and a KvK opponent's top alliances
// (scripts/kvk.ts). Stored as kind = 'full' watch snapshots with roster.watch_profiles.
// Cost: one API request per member, so about 100 per alliance.
import type pg from "pg";
import { int, mergeMembers, storeWatched } from "./collect.ts";
import { dayKey } from "./days.ts";
import { apiGet, type ApiAlliance, type ApiBoard } from "./mightpulse.ts";

export type FullTarget = { aid: number; abbr?: string | null };

/** A kingdom's top alliances by power (1 request). */
export async function topAlliances(kid: number, n: number): Promise<FullTarget[]> {
  const { data } = await apiGet<ApiBoard>(`/kingdoms/${kid}/ranks?board=alliance_power&limit=${n}`);
  return (data.boards?.find((b) => b.key === "alliance_power")?.rows ?? [])
    .filter((r) => r.aid != null)
    .map((r) => ({ aid: Number(r.aid), abbr: r.abbr ?? null }));
}

/**
 * Take today's full roster of each target alliance in kingdom `kid`, skipping any that already have
 * one this tracking day (so retries and hourly callers cost nothing extra). Two at a time: each call
 * is ~100 requests, well inside the Mighty plan's 360 a minute.
 */
export async function fullRosters(pool: pg.Pool, kid: number, targets: FullTarget[], label: string):
  Promise<{ message: string; failed: number }> {
  const today = dayKey(new Date());
  const { rows } = await pool.query<{ aid: string; taken_at: string }>(
    `SELECT aid, max(taken_at) AS taken_at FROM roster.watch_snapshots
     WHERE kind = 'full' AND aid = ANY($1::bigint[]) AND taken_at > now() - interval '2 days' GROUP BY aid`,
    [targets.map((t) => t.aid)]);
  const done = new Set(rows.filter((r) => dayKey(r.taken_at) === today).map((r) => Number(r.aid)));
  const queue = targets.filter((t) => !done.has(t.aid));
  if (!queue.length) return { message: `${label}: all ${targets.length} full rosters already taken today`, failed: 0 };

  let ok = 0, players = 0, failed = 0, left: number | null = null;
  const errors: string[] = [];
  await Promise.all(Array.from({ length: 2 }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      try {
        const { data, remainingDay } = await apiGet<ApiAlliance>(`/alliances/${t.aid}?include=info,roster,members_full&wait=60`);
        if (int(data.alliance?.aid) !== t.aid) throw new Error(`asked for ${t.aid}, got ${data.alliance?.aid}`);
        if (!mergeMembers(data).length) throw new Error("no members");
        const now = new Date();
        now.setMilliseconds(0);
        players += await storeWatched(pool, t.aid, data, now.toISOString(), "full", kid);
        ok++;
        left = remainingDay;
      } catch (err) {
        failed++;
        if (errors.length < 3) errors.push(`[${t.abbr ?? t.aid}] ${err instanceof Error ? err.message : err}`);
      }
    }
  }));
  const more = failed > errors.length ? ` and ${failed - errors.length} more` : "";
  return {
    message: `${label}: ${ok} full rosters (${players} players)${done.size ? `, ${done.size} already done` : ""}` +
      `${failed ? `, FAILED ${errors.join(", ")}${more}` : ""}${left != null ? `; daily requests left: ${left}` : ""}`,
    failed,
  };
}
