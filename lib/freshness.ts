// When each kind of data was last refreshed, for the status line in the top bar.
import { db } from "./db.ts";
import type { Job } from "./lastRun.ts";

export type Source = {
  key: Job; label: string;
  every: string;                // how often it's collected, e.g. "Hourly"
  at: string | null;            // last successful refresh (roster: newest snapshot of any kind)
  failed: string | null;        // message when the latest attempt failed
  failedAt: string | null;
  stale: boolean;               // older than expected for its schedule
};

const LABELS: [Job, string, string, number][] = [ // job, label, schedule, hours before it counts as stale
  ["refresh", "Rosters", "Hourly", 3],
  ["snapshot", "Heroes & gear", "Daily", 30],
  ["power", "Power breakdown", "Daily", 30],
  ["positions", "Map positions", "Every 6 hours", 14],
  ["events", "Event boards", "Hourly", 3],
  ["calendar", "Calendar", "Hourly", 3],
  ["kvk", "KvK", "Hourly", 3],
  ["neighbors", "Neighbour kingdoms", "Daily", 30],
  ["kingdoms", "All kingdoms", "Daily", 30],
];

type RunRow = { job: Job; last_ok: string | null; last_at: string; last_good: boolean; last_message: string };

export async function getFreshness(): Promise<{ sources: Source[]; now: number } | null> {
  try {
    const pool = await db();
    const [runs, snap] = await Promise.all([
      pool.query<RunRow>(
        `SELECT job, max(at) FILTER (WHERE ok) AS last_ok, max(at) AS last_at,
           (array_agg(ok ORDER BY at DESC))[1] AS last_good, (array_agg(message ORDER BY at DESC))[1] AS last_message
         FROM roster.runs GROUP BY job`),
      pool.query<{ at: string | null }>("SELECT max(taken_at) AS at FROM roster.snapshots"),
    ]);
    const now = Date.now();
    const byJob = new Map(runs.rows.map((r) => [r.job, r]));
    const sources = LABELS.map(([key, label, every, hours]): Source => {
      const r = byJob.get(key);
      const at = key === "refresh" ? snap.rows[0]?.at ?? null : r?.last_ok ?? null;
      const iso = at ? new Date(at).toISOString() : null;
      return {
        key, label, every, at: iso,
        failed: r && !r.last_good ? r.last_message : null,
        failedAt: r && !r.last_good ? new Date(r.last_at).toISOString() : null,
        stale: iso != null && now - Date.parse(iso) > hours * 3_600_000,
      };
    });
    return { sources, now };
  } catch {
    return null; // the status line is optional; pages show their own database errors
  }
}
