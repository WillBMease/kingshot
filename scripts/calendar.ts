// Store the kingdom's in-game event calendar (current and upcoming events). Needs a Mighty key; with a
// free key it checks /v1/usage (free) and exits. Cost: 1 request per run, so it's fine to run hourly.
//   npm run calendar
import { closeDb, db } from "../lib/db.ts";
import { KID } from "../lib/config.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { apiGet } from "../lib/mightpulse.ts";

type CalEvent = { name: string; category?: string; when?: string; begin_ts?: number; end_ts?: number };
type Calendar = { date?: string; count?: number; categories?: { name: string; events?: CalEvent[] }[] };

async function run(): Promise<string> {
  const pool = await db();
  const { data: usage } = await apiGet<{ mighty?: boolean }>("/usage");
  if (!usage.mighty) return "skipped: the event calendar needs a Mighty key";

  const { data } = await apiGet<Calendar>(`/kingdoms/${KID}/events`);
  const events = (data.categories ?? [])
    .flatMap((c) => (c.events ?? []).map((e) => ({ ...e, category: e.category ?? c.name })))
    .filter((e) => e.name && e.begin_ts && e.end_ts);
  for (const e of events)
    await pool.query(
      `INSERT INTO roster.calendar (kid, name, begin_at, end_at, category, when_text)
       VALUES ($1, $2, to_timestamp($3), to_timestamp($4), $5, $6)
       ON CONFLICT (kid, name, begin_at) DO UPDATE SET end_at = excluded.end_at, category = excluded.category,
         when_text = excluded.when_text, last_seen_at = now()`,
      [KID, e.name, e.begin_ts, e.end_ts, e.category ?? null, e.when ?? null]);
  return `${events.length} events listed for ${data.date ?? "today"}`;
}

try {
  const message = await run();
  console.log(message);
  await writeLastRun("calendar", { ok: true, message });
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Calendar failed: ${message}`);
  await writeLastRun("calendar", { ok: false, message }).catch(() => {});
  process.exitCode = 1;
} finally {
  await closeDb();
}
