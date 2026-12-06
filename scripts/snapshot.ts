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
// After the rosters, members seen in a tracked alliance in the last 60 days who aren't in any tracked
// roster today are looked up by id (one request each), so their history continues while they're away.
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import type pg from "pg";
import { closeDb, db } from "../lib/db.ts";
import { DATA_DIR } from "../lib/paths.ts";
import { ALLIANCES, KID, type TrackedAlliance } from "../lib/config.ts";
import { dayKey } from "../lib/days.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { apiGet, type ApiAlliance, type ApiBoard, type ApiMember } from "../lib/mightpulse.ts";
import { trackAway } from "../lib/away.ts";
import { compactGovGear, compactHeroes, compactRanks, compactTroops, hashOf } from "../lib/profile.ts";

const dryRun = process.argv.includes("--dry-run");
const ifMissing = process.argv.includes("--if-missing");
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).toLowerCase();

const int = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nextMinute = () => sleep(61_000 - (Date.now() % 60_000));

type FullMember = ApiMember & {
  vip?: number | null; x?: number | null; y?: number | null;
  heroes?: unknown[]; ranks?: unknown; gov_gear?: unknown; troops?: unknown;
};

// Members come either flat (roster / members_base) or as full profiles with the player nested under
// `player` and alliance rank on the outside. Flatten both, merging by uid (later sources win).
function mergeMembers(a: ApiAlliance): FullMember[] {
  const merged = new Map<number, FullMember>();
  const lists = [a.roster ?? [], a.members ?? []] as Record<string, unknown>[][];
  for (const list of lists) {
    for (const raw of list) {
      const player = (raw.player && typeof raw.player === "object" ? raw.player : {}) as Record<string, unknown>;
      const m = { ...raw, ...player } as Record<string, unknown>;
      delete m.player;
      delete m.alliance; // the player's nested alliance summary, not needed per member
      const uid = int(m.uid);
      if (uid == null) continue;
      const row = (merged.get(uid) ?? { uid }) as Record<string, unknown>;
      for (const [k, v] of Object.entries(m)) if (v != null) row[k] = v;
      row.governor_id ??= m.fid ?? null;
      merged.set(uid, row as FullMember);
    }
  }
  return [...merged.values()];
}

async function needsSnapshot(pool: pg.Pool, tag: string): Promise<boolean> {
  const today = dayKey(new Date());
  const { rows } = await pool.query<{ taken_at: string }>(
    "SELECT taken_at FROM roster.snapshots WHERE tag = $1 ORDER BY taken_at DESC LIMIT 1", [tag]);
  return !rows[0] || dayKey(rows[0].taken_at) !== today;
}

type BoardRowIn = { rank: number; aid?: number; abbr?: string; name?: string; score?: number };

async function store(pool: pg.Pool, t: TrackedAlliance, alliance: ApiAlliance, members: FullMember[],
  boardRows: BoardRowIn[], takenAt: string): Promise<number> {
  const info = alliance.alliance ?? {};
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [{ id: sid }] } = await client.query<{ id: number }>(
      `INSERT INTO roster.snapshots (taken_at, kid, tag, abbr, aid, alliance_name, alliance_power, member_count,
         power_rank, leader_name, members_fresh, members_pending)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [takenAt, KID, t.tag, info.abbr ?? null, int(info.aid), info.name ?? null, int(info.power),
        int(info.count) ?? members.length, int(info.power_rank), info.leader_name ?? null,
        int(alliance.members_fresh), int(alliance.members_pending)]);

    // One multi-row insert per table, via unnest over parallel arrays.
    await client.query(
      `INSERT INTO roster.member_snapshots (snapshot_id, uid, governor_id, nick_name, power, town_center_level,
         kills, alliance_rank, alliance_rank_label, avatar_url)
       SELECT $1, * FROM unnest($2::bigint[], $3::bigint[], $4::text[], $5::bigint[], $6::int[],
         $7::bigint[], $8::int[], $9::text[], $10::text[])
       ON CONFLICT (snapshot_id, uid) DO NOTHING`,
      [sid, members.map((m) => m.uid), members.map((m) => int(m.governor_id)), members.map((m) => m.nick_name ?? null),
        members.map((m) => int(m.power)), members.map((m) => int(m.town_center_level)), members.map((m) => int(m.kills)),
        members.map((m) => int(m.alliance_rank)), members.map((m) => m.alliance_rank_label ?? null),
        members.map((m) => m.avatar_url ?? null)]);

    // Full profiles: distinct hero/gear versions go to profile_blobs once; every member gets a row.
    const profiled = members.filter((m) => m.heroes || m.ranks || m.gov_gear || m.troops);
    if (profiled.length) {
      const blobs = new Map<string, { kind: string; data: unknown }>();
      const rows = profiled.map((m) => {
        const heroes = m.heroes ? compactHeroes(m.heroes as never[]) : null;
        const gear = m.gov_gear ? compactGovGear(m.gov_gear) : null;
        const hh = heroes?.length ? hashOf(heroes) : null;
        const gh = gear && !gear.hidden ? hashOf(gear.items) : null;
        if (hh) blobs.set(hh, { kind: "heroes", data: heroes });
        if (gh) blobs.set(gh, { kind: "gov_gear", data: gear!.items });
        return { m, hh, gh, hidden: gear ? gear.hidden : null, troops: compactTroops(m.troops), ranks: compactRanks(m.ranks) };
      });
      await client.query(
        `INSERT INTO roster.profile_blobs (hash, kind, data, first_seen)
         SELECT h, k, d::jsonb, $4 FROM unnest($1::text[], $2::text[], $3::text[]) AS t(h, k, d)
         ON CONFLICT (hash) DO NOTHING`,
        [[...blobs.keys()], [...blobs.values()].map((b) => b.kind), [...blobs.values()].map((b) => JSON.stringify(b.data)), takenAt]);
      await client.query(
        `INSERT INTO roster.member_profiles (snapshot_id, uid, vip, x, y, heroes_hash, gov_gear_hash, gov_gear_hidden, troops, ranks)
         SELECT $1, uid, vip, x, y, hh, gh, hidden, troops::jsonb, ranks::jsonb
         FROM unnest($2::bigint[], $3::int[], $4::int[], $5::int[], $6::text[], $7::text[], $8::bool[], $9::text[], $10::text[])
           AS t(uid, vip, x, y, hh, gh, hidden, troops, ranks)
         ON CONFLICT (snapshot_id, uid) DO NOTHING`,
        [sid, rows.map((r) => r.m.uid), rows.map((r) => int(r.m.vip)), rows.map((r) => int(r.m.x)), rows.map((r) => int(r.m.y)),
          rows.map((r) => r.hh), rows.map((r) => r.gh), rows.map((r) => r.hidden),
          rows.map((r) => (r.troops ? JSON.stringify(r.troops) : null)), rows.map((r) => (r.ranks ? JSON.stringify(r.ranks) : null))]);
    }

    await client.query(
      `INSERT INTO roster.kingdom_alliances (snapshot_id, rank, aid, abbr, name, score)
       SELECT $1, * FROM unnest($2::int[], $3::bigint[], $4::text[], $5::text[], $6::bigint[])
       ON CONFLICT (snapshot_id, aid) DO NOTHING`,
      [sid, boardRows.map((r) => r.rank), boardRows.map((r) => r.aid), boardRows.map((r) => r.abbr ?? null),
        boardRows.map((r) => r.name ?? null), boardRows.map((r) => int(r.score))]);

    await client.query("COMMIT");
    return sid;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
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
      // Rosters are done; finish the away lookups if an earlier run stopped before them.
      const away = await trackAway(pool).catch((err) => `away members FAILED, ${err instanceof Error ? err.message : err}`);
      return { ok: !away.includes("FAILED"), message: `skipped: every alliance already has a snapshot for ${dayKey(new Date())}; ${away}` };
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
      const sid = await store(pool, t, alliance, members, boardRows, takenAt);
      const withHeroes = members.filter((m) => m.heroes?.length).length;
      results.push(`${t.tag}: stored #${sid} (${members.length} members, ${withHeroes} with heroes)${stale}`);
    } catch (err) {
      failed++;
      results.push(`${t.tag}: FAILED, ${err instanceof Error ? err.message : err}`);
    }
  }
  if (pool) {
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
