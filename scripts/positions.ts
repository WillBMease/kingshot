// Every 6 hours (GitHub Actions): look up the city position, shield and burn timers and a daily history
// row of every player we can find in the kingdom (see lib/positions.ts). One API request per player,
// batched 50 at a time and paced to 300 a minute: about 3,000 a pass once players with no city drop to
// a daily check, so it needs the Mighty plan's 30,000-a-day limit.
//   node scripts/positions.ts             full pass
//   node scripts/positions.ts --limit=100 just the first 100 players (a quick test)
import { closeDb, db } from "../lib/db.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { refreshPositions } from "../lib/positions.ts";

const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const limit = limitArg ? Number(limitArg.split("=")[1]) : Infinity;
// --if-stale=H: do nothing if a pass succeeded in the last H hours (for backup triggers, since
// GitHub's own 6-hourly schedule drops most runs and a duplicate pass costs ~4,500 requests).
const staleArg = process.argv.find((a) => a.startsWith("--if-stale="));
const staleHours = staleArg ? Number(staleArg.split("=")[1]) : null;

try {
  if (!process.env.MIGHTPULSE_KEY?.trim()) throw new Error("MIGHTPULSE_KEY is not set");
  if (staleHours != null) {
    const { rows: [r] } = await (await db()).query<{ at: string | null }>(
      "SELECT max(at) AS at FROM roster.runs WHERE job = 'positions' AND ok AND at > now() - make_interval(hours => $1)", [staleHours]);
    if (r?.at) {
      console.log(`Positions: a pass already ran at ${new Date(r.at).toISOString()}, within ${staleHours}h; skipping.`);
      process.exit(0);
    }
  }
  const message = await refreshPositions(await db(), { limit });
  console.log(message);
  await writeLastRun("positions", { ok: true, message });
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Positions failed: ${message}`);
  await writeLastRun("positions", { ok: false, message }).catch(() => {});
  process.exitCode = 1;
} finally {
  await closeDb();
}
