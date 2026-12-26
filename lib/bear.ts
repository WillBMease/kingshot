// Bear Trap damage rankings over time (from screenshots: the upload page, or scripts/bear.ts), with a
// suggested 5-wave split from each member's recent average damage.
import { cacheLife, cacheTag } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { db } from "./db.ts";
import { avatarsOf } from "./avatars.ts";
import { avatarSrc } from "./format.ts";
import { getDashboard } from "./stats.ts";

/** Runs shown as history columns, and runs averaged for the wave split. */
export const HISTORY_RUNS = 8;
export const AVG_RUNS = 3;
export const WAVES = 5;

export type BearRun = { id: number; runOn: string; trap: number; label: string; total: number; players: number; unmatched: number };

export type BearPlayer = {
  uid: number | null;
  name: string;
  avatar: string | null;
  inAlliance: boolean;
  power: number | null;
  /** Damage on each run in `runs` (aligned), null if not on that board. */
  damage: (number | null)[];
  /** Rank on the latest run, and damage change vs their previous run on the same trap. */
  latestRank: number | null;
  change: number | null;
  avg: number | null;    // average of their last AVG_RUNS runs on the board
  best: number | null;
  joined: number;        // runs in `runs` they're on
  wave: number | null;   // suggested wave (1 = strongest), members with damage on file only
};

export type BearTrap = {
  runs: BearRun[];       // newest first, up to HISTORY_RUNS
  runCount: number;
  players: BearPlayer[]; // by latest rank, then average
  missed: BearPlayer[];  // current members on one of the earlier runs shown but not the latest
};

const runLabel = (runOn: string, trap: number) =>
  `${new Date(`${runOn}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} · T${trap}`;

/** Cache tag cleared when a run is saved or deleted. */
export const bearTag = (tag: string) => `bear:${tag}`;

export async function getBearTrap(tag: string): Promise<BearTrap | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  cacheTag(bearTag(tag));
  const pool = await db();
  const { rows: allRuns } = await pool.query<{ id: number; run_on: string; trap: number; total: number; players: number; unmatched: number }>(
    `SELECT r.id, to_char(r.run_on, 'YYYY-MM-DD') AS run_on, r.trap,
            coalesce(sum(b.damage), 0)::bigint AS total, count(b.rank)::int AS players,
            count(b.rank) FILTER (WHERE b.uid IS NULL)::int AS unmatched
     FROM roster.bear_runs r LEFT JOIN roster.bear_rows b ON b.run_id = r.id
     WHERE r.tag = $1 GROUP BY r.id ORDER BY r.run_on DESC, r.trap DESC`, [tag]);
  if (!allRuns.length) return null;
  const runs: BearRun[] = allRuns.slice(0, HISTORY_RUNS).map((r) => ({
    id: Number(r.id), runOn: r.run_on, trap: r.trap, label: runLabel(r.run_on, r.trap),
    total: Number(r.total), players: r.players, unmatched: r.unmatched,
  }));

  const [{ rows }, d] = await Promise.all([
    pool.query<{ run_id: number; rank: number; name: string; damage: number; uid: number | null }>(
      "SELECT run_id, rank, name, damage, uid FROM roster.bear_rows WHERE run_id = ANY($1::bigint[])", [allRuns.map((r) => r.id)]),
    getDashboard(tag),
  ]);
  const members = new Map((d?.members ?? []).map((m) => [m.uid, m]));
  const avatars = await avatarsOf(rows.map((r) => r.uid).filter((u): u is number => u != null).filter((u) => !members.has(Number(u))));

  // One entry per uid, or per board name for unmatched rows.
  const order = new Map(allRuns.map((r, i) => [Number(r.id), i])); // 0 = newest
  const trapOf = new Map(allRuns.map((r) => [Number(r.id), r.trap]));
  type Hit = { run: number; trap: number; rank: number; damage: number; name: string };
  const hits = new Map<string, { uid: number | null; list: Hit[] }>();
  for (const r of rows) {
    const key = r.uid != null ? `u${r.uid}` : `n${r.name}`;
    const e = hits.get(key) ?? { uid: r.uid != null ? Number(r.uid) : null, list: [] };
    e.list.push({ run: order.get(Number(r.run_id))!, trap: trapOf.get(Number(r.run_id))!, rank: r.rank, damage: Number(r.damage), name: r.name });
    hits.set(key, e);
  }

  const players: BearPlayer[] = [...hits.values()].map(({ uid, list }) => {
    list.sort((a, b) => a.run - b.run);
    const m = uid != null ? members.get(uid) : undefined;
    const latest = list[0].run === 0 ? list[0] : null;
    const prev = latest ? list.find((h) => h.run > 0 && h.trap === latest.trap) : undefined;
    const recent = list.slice(0, AVG_RUNS);
    return {
      uid, name: m?.name ?? list[0].name,
      avatar: m?.avatar ?? (uid != null ? avatarSrc(avatars.get(uid)) : null),
      inAlliance: !!m, power: m?.power ?? null,
      damage: runs.map((_, i) => list.find((h) => h.run === i)?.damage ?? null),
      latestRank: latest?.rank ?? null,
      change: latest && prev ? latest.damage - prev.damage : null,
      avg: Math.round(recent.reduce((s, h) => s + h.damage, 0) / recent.length),
      best: Math.max(...list.map((h) => h.damage)),
      joined: list.filter((h) => h.run < runs.length).length,
      wave: null,
    };
  });

  // Waves: current members by recent average, cut into WAVES groups of (nearly) equal size.
  const ranked = players.filter((p) => p.inAlliance && p.avg != null).sort((a, b) => b.avg! - a.avg!);
  const size = Math.ceil(ranked.length / WAVES);
  ranked.forEach((p, i) => { p.wave = Math.floor(i / size) + 1; });

  players.sort((a, b) => (a.latestRank ?? Infinity) - (b.latestRank ?? Infinity) || (b.avg ?? 0) - (a.avg ?? 0));
  const missed = players.filter((p) => p.inAlliance && p.latestRank == null && p.damage.some((x) => x != null));
  return { runs, runCount: allRuns.length, players, missed };
}
