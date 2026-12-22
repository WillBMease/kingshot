// Outcome of scheduled job runs, kept in Postgres so the dashboard sees failures from any machine.
import { db } from "./db.ts";

export type Job = "refresh" | "snapshot" | "events" | "kvk" | "calendar" | "positions" | "neighbors" | "power" | "kingdoms";
export type LastRun = { at: string; ok: boolean; message: string };

export async function writeLastRun(job: Job, r: Omit<LastRun, "at">): Promise<void> {
  await (await db()).query("INSERT INTO roster.runs (job, ok, message) VALUES ($1, $2, $3)", [job, r.ok, r.message]);
}

export async function readLastRun(job: Job): Promise<LastRun | null> {
  try {
    const { rows } = await (await db()).query<LastRun>(
      "SELECT at, ok, message FROM roster.runs WHERE job = $1 ORDER BY at DESC LIMIT 1", [job]);
    return rows[0] ?? null;
  } catch {
    return null;
  }
}
