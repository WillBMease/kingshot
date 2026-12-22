// Daily: every kingdom's stats, to compare kingdoms of the same age, and last KvK season's prep scores
// (lib/kingdomStats.ts). Kingdoms within 150 numbers of ours are read daily, the rest weekly.
//   node scripts/kingdoms.ts            whatever is due
//   node scripts/kingdoms.ts --force    every kingdom again
// Cost: the list (a few dozen requests) + about 650 a day; ~2,600 the first time. The prep scores are
// ~1,250 requests once per season, repeated daily only while the season is still being played.
import { closeDb, db } from "../lib/db.ts";
import { collectKingdoms, collectKvkResults } from "../lib/kingdomStats.ts";
import { writeLastRun } from "../lib/lastRun.ts";

try {
  if (!process.env.MIGHTPULSE_KEY?.trim()) throw new Error("MIGHTPULSE_KEY is not set");
  const pool = await db();
  const { ok, message: kingdoms } = await collectKingdoms(pool, { force: process.argv.includes("--force") });
  const kvk = await collectKvkResults(pool).catch((err) => `KvK results: FAILED, ${err instanceof Error ? err.message : err}`);
  const message = `${kingdoms}; ${kvk}`;
  (ok ? console.log : console.error)(message);
  await writeLastRun("kingdoms", { ok, message });
  if (!ok) process.exitCode = 1;
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Kingdoms failed: ${message}`);
  await writeLastRun("kingdoms", { ok: false, message }).catch(() => {});
  process.exitCode = 1;
} finally {
  await closeDb();
}
