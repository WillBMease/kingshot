// Daily: what every IXO and FLO member's power is made of (troops, buildings, research, heroes, gear,
// charms, pets, masters), stored in roster.power_parts. One request per member (~200 a day).
//   node scripts/power.ts            skip an alliance that already has today's readings
//   node scripts/power.ts --force    fetch again
import { closeDb, db } from "../lib/db.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { collectPower } from "../lib/powerCollect.ts";

try {
  if (!process.env.MIGHTPULSE_KEY?.trim()) throw new Error("MIGHTPULSE_KEY is not set");
  const { ok, message } = await collectPower(await db(), { force: process.argv.includes("--force") });
  (ok ? console.log : console.error)(message);
  await writeLastRun("power", { ok, message });
  if (!ok) process.exitCode = 1;
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Power breakdown failed: ${message}`);
  await writeLastRun("power", { ok: false, message }).catch(() => {});
  process.exitCode = 1;
} finally {
  await closeDb();
}
