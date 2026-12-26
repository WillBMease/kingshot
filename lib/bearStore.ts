// Storing Bear Trap runs: used by the upload page and by scripts/bear.ts.
import type pg from "pg";
import type { TrackedAlliance } from "./config.ts";
import type { Candidate } from "./bearMatch.ts";

/**
 * Every name each uid has had in this alliance, plus how names were read on earlier boards once someone
 * confirmed who they were (so a name the reader can't handle only has to be picked once).
 */
export async function bearCandidates(pool: pg.Pool, tag: string): Promise<Candidate[]> {
  const { rows } = await pool.query<{ uid: number; name: string; last_at: string; current: boolean }>(
    `WITH latest AS (SELECT id FROM roster.snapshots WHERE tag = $1 ORDER BY taken_at DESC LIMIT 1)
     SELECT m.uid, m.nick_name AS name, max(s.taken_at) AS last_at,
            bool_or(m.snapshot_id = (SELECT id FROM latest)) AS current
     FROM roster.member_snapshots m JOIN roster.snapshots s ON s.id = m.snapshot_id
     WHERE s.tag = $1 AND m.nick_name IS NOT NULL
     GROUP BY m.uid, m.nick_name`, [tag]);
  const { rows: read } = await pool.query<{ uid: number; name: string; last_at: string }>(
    `SELECT b.uid, b.read_as AS name, max(r.imported_at) AS last_at
     FROM roster.bear_rows b JOIN roster.bear_runs r ON r.id = b.run_id
     WHERE r.tag = $1 AND b.uid IS NOT NULL AND b.read_as <> '' GROUP BY b.uid, b.read_as`, [tag]);
  const here = new Set(rows.filter((r) => r.current).map((r) => Number(r.uid)));
  const known = new Set(rows.map((r) => Number(r.uid)));
  return [
    ...rows.map((r) => ({ uid: Number(r.uid), name: r.name, current: r.current, inAlliance: here.has(Number(r.uid)), lastAt: r.last_at })),
    ...read.filter((r) => known.has(Number(r.uid)))
      .map((r) => ({ uid: Number(r.uid), name: r.name, current: false, inAlliance: here.has(Number(r.uid)), lastAt: r.last_at, reading: true })),
  ];
}

/** Each uid's most recent real name. */
export function latestNames(candidates: Candidate[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const c of [...candidates].filter((c) => !c.reading).sort((a, b) => a.lastAt.localeCompare(b.lastAt) || Number(a.current) - Number(b.current))) out.set(c.uid, c.name);
  return out;
}

export type BearInput = { rank: number; name: string; damage: number; uid: number | null; by: string | null; readAs?: string | null };
export type BearRunInput = { runOn: string; trap: 1 | 2; source: string; rows: BearInput[] };

export class RunExists extends Error {}

/**
 * Store a run. `runId` rewrites that run (its date and trap may change). A different run already stored
 * for the same date and trap is only overwritten with `replace`; otherwise RunExists is thrown.
 */
export async function saveBearRun(pool: pg.Pool, a: TrackedAlliance, run: BearRunInput, o: { replace?: boolean; runId?: number } = {}): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const at = [a.tag, run.runOn, run.trap];
    const id = o.runId ?? null;
    if (o.replace) await client.query("DELETE FROM roster.bear_runs WHERE tag = $1 AND run_on = $2 AND trap = $3 AND id IS DISTINCT FROM $4", [...at, id]);
    else {
      const { rowCount } = await client.query("SELECT 1 FROM roster.bear_runs WHERE tag = $1 AND run_on = $2 AND trap = $3 AND id IS DISTINCT FROM $4", [...at, id]);
      if (rowCount) throw new RunExists(`Trap ${run.trap} on ${run.runOn} is already stored for [${a.tag}]`);
    }
    if (id != null) await client.query("DELETE FROM roster.bear_rows WHERE run_id IN (SELECT id FROM roster.bear_runs WHERE id = $1 AND tag = $2)", [id, a.tag]);
    const { rows: [made] } = id != null
      ? await client.query<{ id: number }>("UPDATE roster.bear_runs SET run_on = $2, trap = $3, imported_at = now() WHERE tag = $1 AND id = $4 RETURNING id", [...at, id])
      : await client.query<{ id: number }>("INSERT INTO roster.bear_runs (tag, run_on, trap, aid, source) VALUES ($1, $2, $3, $4, $5) RETURNING id", [...at, a.aid, run.source]);
    if (!made) throw new Error("the run being corrected no longer exists");
    const r = run.rows;
    await client.query(
      `INSERT INTO roster.bear_rows (run_id, rank, name, damage, uid, matched_by, read_as)
       SELECT $1, * FROM unnest($2::int[], $3::text[], $4::bigint[], $5::bigint[], $6::text[], $7::text[])`,
      [made.id, r.map((x) => x.rank), r.map((x) => x.name), r.map((x) => x.damage), r.map((x) => x.uid), r.map((x) => x.by), r.map((x) => x.readAs ?? null)]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
