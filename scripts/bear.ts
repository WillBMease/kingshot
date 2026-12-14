// Import one Bear Trap damage ranking (read off in-game screenshots) into roster.bear_runs/bear_rows.
// The game shows these boards only inside the alliance and MightPulse doesn't have them.
//
//   npm run bear -- data/bear/2026-12-14-trap1.csv --date 2026-12-14 --trap 1 [--tag IXO] [--replace] [--dry-run]
//
// The CSV has a header row and the columns rank,name,damage and optionally uid (to pin a name the
// matcher gets wrong or can't find). Names may keep their "[IXO]" prefix; commas in numbers are fine
// if the field is quoted. Each name is matched to a member: first by their current roster name, then
// by any name they've had in the alliance, then loosely (ignoring case, spaces, accents and an
// "Arizona" prefix). Unmatched names are still stored, with no uid, and listed at the end.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { closeDb, db } from "../lib/db.ts";
import { findAlliance, HOME } from "../lib/config.ts";
import { matchNames, type Candidate } from "../lib/bearMatch.ts";

const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const date = opt("date");
const trap = Number(opt("trap") ?? 1);
const alliance = findAlliance(opt("tag") ?? HOME.tag);
const replace = args.includes("--replace");
const dryRun = args.includes("--dry-run");

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}
if (!file) fail("Usage: npm run bear -- <file.csv> --date YYYY-MM-DD --trap 1|2 [--tag IXO] [--replace] [--dry-run]");
if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail("--date YYYY-MM-DD is required");
if (trap !== 1 && trap !== 2) fail("--trap must be 1 or 2");
if (!alliance) fail(`Unknown alliance ${opt("tag")}`);

/** Minimal CSV: quoted fields with commas, no embedded newlines. */
function parseCsv(text: string): string[][] {
  return text.split(/\r?\n/).filter((l) => l.trim()).map((line) => {
    const out: string[] = [];
    let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  });
}

type Input = { rank: number; name: string; damage: number; uid: number | null };

function readInput(path: string): Input[] {
  const [header, ...lines] = parseCsv(readFileSync(path, "utf8"));
  const col = (n: string) => header.findIndex((h) => h.toLowerCase() === n);
  const [ri, ni, di, ui] = [col("rank"), col("name"), col("damage"), col("uid")];
  if (ri < 0 || ni < 0 || di < 0) fail("CSV header must include rank,name,damage");
  const rows = lines.map((l, i) => {
    const rank = Number(l[ri]);
    const damage = Number((l[di] ?? "").replace(/[,\s]/g, ""));
    const name = (l[ni] ?? "").replace(/^\s*\[[^\]]{1,6}\]\s*/, "").trim();
    const uid = ui >= 0 && l[ui] ? Number(l[ui]) : null;
    if (!Number.isInteger(rank) || rank < 1 || !name || !Number.isFinite(damage) || (uid != null && !Number.isSafeInteger(uid))) {
      fail(`Line ${i + 2} is not valid: ${l.join(",")}`);
    }
    return { rank, name, damage, uid };
  });
  const ranks = new Set(rows.map((r) => r.rank));
  if (ranks.size !== rows.length) fail("Duplicate ranks in the CSV");
  rows.sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].damage > rows[i - 1].damage) console.warn(`warning: rank ${rows[i].rank} has more damage than rank ${rows[i - 1].rank}; check the numbers`);
  }
  const gaps = rows.length ? rows.at(-1)!.rank - rows.length : 0;
  if (gaps) console.warn(`warning: ${gaps} rank(s) missing between 1 and ${rows.at(-1)!.rank}`);
  return rows;
}

async function main() {
  const rows = readInput(file!);
  const pool = await db();

  // Every name each uid has had in this alliance, newest first, and who is in the latest roster.
  const { rows: names } = await pool.query<{ uid: number; nick_name: string; last_at: string; current: boolean }>(
    `WITH latest AS (SELECT id FROM roster.snapshots WHERE tag = $1 ORDER BY taken_at DESC LIMIT 1)
     SELECT m.uid, m.nick_name, max(s.taken_at) AS last_at,
            bool_or(m.snapshot_id = (SELECT id FROM latest)) AS current
     FROM roster.member_snapshots m JOIN roster.snapshots s ON s.id = m.snapshot_id
     WHERE s.tag = $1 AND m.nick_name IS NOT NULL
     GROUP BY m.uid, m.nick_name`, [alliance!.tag]);
  const currentUids = new Set(names.filter((n) => n.current).map((n) => n.uid));
  const candidates: Candidate[] = names.map((n) => ({
    uid: Number(n.uid), name: n.nick_name, current: n.current, inAlliance: currentUids.has(Number(n.uid)), lastAt: n.last_at,
  }));
  const nameOf = new Map<number, string>();
  for (const c of [...candidates].sort((a, b) => a.lastAt.localeCompare(b.lastAt))) nameOf.set(c.uid, c.name);

  const matched = matchNames(rows.map((r) => r.name), candidates);
  const out = rows.map((r, i) => r.uid != null
    ? { ...r, uid: r.uid, by: "manual" as const }
    : { ...r, uid: matched[i]?.uid ?? null, by: matched[i]?.by ?? null });

  const twice = new Map<number, number[]>();
  for (const r of out) if (r.uid != null) twice.set(r.uid, [...(twice.get(r.uid) ?? []), r.rank]);
  for (const [uid, ranks] of twice) {
    if (ranks.length > 1) console.warn(`warning: ranks ${ranks.join(", ")} all matched ${nameOf.get(uid)} (${uid}); pin the right one with a uid column`);
  }

  console.log(`[${alliance!.tag}] Bear Trap ${trap}, ${date}: ${out.length} rows`);
  for (const r of out) {
    const note = r.uid == null ? "UNMATCHED"
      : r.by === "current" && nameOf.get(r.uid) === r.name ? "" : `${r.by} → ${nameOf.get(r.uid) ?? "?"} (${r.uid})`;
    console.log(`${String(r.rank).padStart(3)}  ${r.name.padEnd(22)} ${r.damage.toLocaleString("en-US").padStart(13)}  ${note}`);
  }
  const unmatched = out.filter((r) => r.uid == null);

  if (dryRun) { console.log("dry run: nothing stored"); return; }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: existing } = await client.query<{ id: number }>(
      "SELECT id FROM roster.bear_runs WHERE tag = $1 AND run_on = $2 AND trap = $3", [alliance!.tag, date, trap]);
    if (existing.length && !replace) {
      throw new Error(`Trap ${trap} on ${date} is already stored for [${alliance!.tag}]; pass --replace to overwrite it`);
    }
    if (existing.length) await client.query("DELETE FROM roster.bear_runs WHERE id = $1", [existing[0].id]);
    const { rows: [run] } = await client.query<{ id: number }>(
      "INSERT INTO roster.bear_runs (tag, aid, run_on, trap, source) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [alliance!.tag, alliance!.aid, date, trap, basename(file!)]);
    await client.query(
      `INSERT INTO roster.bear_rows (run_id, rank, name, damage, uid, matched_by)
       SELECT $1, * FROM unnest($2::int[], $3::text[], $4::bigint[], $5::bigint[], $6::text[])`,
      [run.id, out.map((r) => r.rank), out.map((r) => r.name), out.map((r) => r.damage), out.map((r) => r.uid), out.map((r) => r.by)]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  console.log(`stored ${out.length} rows${unmatchedNote(unmatched)}`);
}

const unmatchedNote = (u: { rank: number; name: string }[]) =>
  u.length ? `; ${u.length} unmatched (${u.map((r) => `#${r.rank} ${r.name}`).join(", ")}): add a uid column to pin them` : "";

try {
  await main();
} catch (err) {
  console.error(`Bear import failed: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
