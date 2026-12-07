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

try {
  if (!process.env.MIGHTPULSE_KEY?.trim()) throw new Error("MIGHTPULSE_KEY is not set");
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
