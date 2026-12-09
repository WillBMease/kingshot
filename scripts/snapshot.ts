// Take a roster snapshot of every tracked alliance (lib/config.ts) and store it in Postgres.
//   npm run snapshot                  snapshot all tracked alliances
//   npm run snapshot -- --dry-run     fetch and print, store nothing
//   npm run snapshot -- --if-missing  only alliances without a snapshot for today's tracking day
//                                     (used by the scheduled retries)
//   npm run snapshot -- --only=FLO    just one alliance
// Every attempt records its outcome in roster.runs, which the dashboard shows when it failed.
// Raw API responses are archived to data/raw/ unless ROSTER_ARCHIVE_RAW=0 (CI has no lasting disk).
// Uses full member profiles (heroes, gear, troops, kingdom ranks) at the same cost as basic ones:
// one request per member of each alliance, plus one for the kingdom board.
// Then the other top alliances (top WATCH_TOP by power) get a full roster too (lib/fullRosters.ts,
// ~100 requests each), so every serious player in the kingdom has heroes and gear on file.
// After the rosters, members seen in a tracked alliance in the last 60 days who aren't in any tracked
// roster today are looked up by id (one request each), so their history continues while they're away.
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import type pg from "pg";
import { closeDb, db } from "../lib/db.ts";
import { int, mergeMembers, store, type BoardRowIn } from "../lib/collect.ts";
import { DATA_DIR } from "../lib/paths.ts";
import { ALLIANCES, KID, TRACKED_AIDS, WATCH_TOP } from "../lib/config.ts";
import { fullRosters } from "../lib/fullRosters.ts";
import { dayKey } from "../lib/days.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { apiGet, type ApiAlliance, type ApiBoard } from "../lib/mightpulse.ts";
import { trackAway } from "../lib/away.ts";

const dryRun = process.argv.includes("--dry-run");
const ifMissing = process.argv.includes("--if-missing");
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).toLowerCase();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nextMinute = () => sleep(61_000 - (Date.now() % 60_000));

async function needsSnapshot(pool: pg.Pool, tag: string): Promise<boolean> {
  const today = dayKey(new Date());
  const { rows } = await pool.query<{ taken_at: string }>(
    "SELECT taken_at FROM roster.snapshots WHERE tag = $1 AND kind = 'full' ORDER BY taken_at DESC LIMIT 1", [tag]);
  return !rows[0] || dayKey(rows[0].taken_at) !== today;
}

/** Full rosters of the kingdom's other top alliances; a few failures are fine, most failing is not. */
async function otherFull(pool: pg.Pool): Promise<{ ok: boolean; message: string }> {
  try {
    const { data: board } = await apiGet<ApiBoard>(`/kingdoms/${KID}/ranks?board=alliance_power&limit=${WATCH_TOP}`);
    const others = (board.boards?.find((b) => b.key === "alliance_power")?.rows ?? [])
      .filter((r) => r.aid != null && !TRACKED_AIDS.has(Number(r.aid)))
      .map((r) => ({ aid: Number(r.aid), abbr: r.abbr ?? null }));
    const r = await fullRosters(pool, KID, others, "other top alliances");
    return { ok: r.failed <= Math.max(1, others.length / 5), message: r.message };
  } catch (err) {
    return { ok: false, message: `other top alliances: FAILED, ${err instanceof Error ? err.message : err}` };
  }
}

async function run(): Promise<{ ok: boolean; message: string }> {
  // Check the key even when we'd skip, so a missing key is reported before the next real run needs it.
  if (!process.env.MIGHTPULSE_KEY?.trim()) throw new Error("MIGHTPULSE_KEY is not set. Add it to web/.env.local");

  // Connect before spending API requests, so a database outage doesn't burn hundreds of them.
  const pool = dryRun ? null : await db();
  let targets = ALLIANCES.filter((a) => !only || a.tag.toLowerCase() === only);
  if (!targets.length) throw new Error(`--only=${only} doesn't match a tracked alliance`);
  if (ifMissing && pool) {
    const keep = await Promise.all(targets.map((t) => needsSnapshot(pool, t.tag)));
    targets = targets.filter((_, i) => keep[i]);
    if (!targets.length) {
      // Rosters are done; finish the other alliances and away lookups if an earlier run stopped before them.
      const others = await otherFull(pool);
      const away = await trackAway(pool).catch((err) => `away members FAILED, ${err instanceof Error ? err.message : err}`);
      return { ok: !away.includes("FAILED") && others.ok,
        message: `skipped: every alliance already has a snapshot for ${dayKey(new Date())}; ${others.message}; ${away}` };
    }
  }

  const { data: board } = await apiGet<ApiBoard>(`/kingdoms/${KID}/ranks?board=alliance_power&limit=30`);
  const boardRows: BoardRowIn[] = (board.boards?.find((b) => b.key === "alliance_power")?.rows ?? [])
    .map((r, i) => ({ ...r, rank: int(r.rank) ?? i + 1 }))
    .filter((r) => r.aid != null);

  const results: string[] = [];
  let failed = 0;
  for (const [i, t] of targets.entries()) {
    // Each full-roster call uses up the rest of the minute, so start the next one in a fresh minute.
    if (i > 0) await nextMinute();
    try {
      // By permanent id, not tag: the in-game tag changes (IXO was BRB for a day as a joke), and the
      // by-tag lookup can serve an old cached copy.
      const { data: alliance, remainingDay } = await apiGet<ApiAlliance>(
        `/alliances/${t.aid}?include=info,roster,members_full&wait=60`);
      const info = alliance.alliance ?? {};
      if (int(info.aid) !== t.aid) throw new Error(`asked for alliance ${t.aid}, got ${info.aid} (${info.name})`);
      if (info.abbr && info.abbr !== t.tag) console.log(`${t.tag} is currently [${info.abbr}] in game`);

      const now = new Date();
      now.setMilliseconds(0);
      const takenAt = now.toISOString();
      if (process.env.ROSTER_ARCHIVE_RAW !== "0") {
        try {
          const rawDir = path.join(DATA_DIR, "raw");
          mkdirSync(rawDir, { recursive: true });
          // Full profiles are ~1MB per alliance, so raw copies are gzipped (~10x smaller).
          writeFileSync(path.join(rawDir, `${takenAt.slice(0, 19).replace(/:/g, "")}Z-${t.tag}.json.gz`),
            gzipSync(JSON.stringify({ alliance, board })));
        } catch (err) {
          console.warn(`raw archive skipped: ${err instanceof Error ? err.message : err}`);
        }
      }

      const members = mergeMembers(alliance);
      const stale = alliance.fresh === false ? " (API copy not fully refreshed)" : "";
      console.log(`${t.tag} ${info.name ?? ""}: ${members.length} members, power ${info.power}, ` +
        `fresh=${alliance.members_fresh} pending=${alliance.members_pending}${stale}; daily requests left: ${remainingDay}`);

      if (!pool) {
        for (const m of [...members].sort((a, b) => (b.power ?? 0) - (a.power ?? 0)).slice(0, 5))
          console.log(`  ${String(m.nick_name).padEnd(24)} ${String(m.power).padStart(14)}  TC${m.town_center_level}`);
        results.push(`${t.tag}: dry run`);
        continue;
      }
      if (!members.length) throw new Error("no members in the API response");
      const sid = await store(pool, t, alliance, members, boardRows, takenAt, "full");
      const withHeroes = members.filter((m) => m.heroes?.length).length;
      results.push(`${t.tag}: stored #${sid} (${members.length} members, ${withHeroes} with heroes)${stale}`);
    } catch (err) {
      failed++;
      results.push(`${t.tag}: FAILED, ${err instanceof Error ? err.message : err}`);
    }
  }
  if (pool) {
    if (targets.length) await nextMinute();
    const others = await otherFull(pool);
    results.push(others.message);
    if (!others.ok) failed++;
    try { results.push(await trackAway(pool)); } catch (err) {
      failed++;
      results.push(`away members: FAILED, ${err instanceof Error ? err.message : err}`);
    }
  }
  return { ok: failed === 0, message: results.join("; ") };
}

const record = async (ok: boolean, message: string) => {
  if (dryRun) return;
  try { await writeLastRun("snapshot", { ok, message }); } catch (err) {
    console.error(`could not record the run: ${err instanceof Error ? err.message : err}`);
  }
};

try {
  const { ok, message } = await run();
  (ok ? console.log : console.error)(message);
  await record(ok, message);
  if (!ok) process.exitCode = 1;
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Snapshot failed: ${message}`);
  await record(false, message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
