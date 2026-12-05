// One-time copy of the old SQLite history (data/roster.db) into Postgres, keeping snapshot ids.
//   node scripts/migrate-from-sqlite.ts
// Refuses to run if Postgres already has snapshots, so it can't create duplicates.
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { closeDb, db } from "../lib/db.ts";
import { DATA_DIR } from "../lib/paths.ts";

const sqlite = new DatabaseSync(path.join(DATA_DIR, "roster.db"), { readOnly: true });
const snaps = sqlite.prepare("SELECT * FROM snapshots ORDER BY id").all() as Record<string, unknown>[];
const members = sqlite.prepare("SELECT * FROM member_snapshots").all() as Record<string, unknown>[];
const boards = sqlite.prepare("SELECT * FROM kingdom_alliances").all() as Record<string, unknown>[];
console.log(`SQLite: ${snaps.length} snapshots, ${members.length} member rows, ${boards.length} board rows`);

const pool = await db();
const client = await pool.connect();
try {
  const { rows: [{ n }] } = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM roster.snapshots");
  if (n > 0) throw new Error(`Postgres already has ${n} snapshots; not copying again.`);

  await client.query("BEGIN");
  const cols = (rows: Record<string, unknown>[], keys: string[]) => keys.map((k) => rows.map((r) => r[k] ?? null));

  const sKeys = ["id", "taken_at", "kid", "tag", "aid", "alliance_name", "alliance_power", "member_count",
    "power_rank", "leader_name", "members_fresh", "members_pending"];
  await client.query(
    `INSERT INTO roster.snapshots (${sKeys.join(",")})
     SELECT * FROM unnest($1::bigint[], $2::timestamptz[], $3::int[], $4::text[], $5::bigint[], $6::text[],
       $7::bigint[], $8::int[], $9::int[], $10::text[], $11::int[], $12::int[])`, cols(snaps, sKeys));

  const mKeys = ["snapshot_id", "uid", "governor_id", "nick_name", "power", "town_center_level", "kills",
    "alliance_rank", "alliance_rank_label", "avatar_url"];
  await client.query(
    `INSERT INTO roster.member_snapshots (${mKeys.join(",")})
     SELECT * FROM unnest($1::bigint[], $2::bigint[], $3::bigint[], $4::text[], $5::bigint[], $6::int[],
       $7::bigint[], $8::int[], $9::text[], $10::text[])`, cols(members, mKeys));

  const bKeys = ["snapshot_id", "rank", "aid", "abbr", "name", "score"];
  await client.query(
    `INSERT INTO roster.kingdom_alliances (${bKeys.join(",")})
     SELECT * FROM unnest($1::bigint[], $2::int[], $3::bigint[], $4::text[], $5::text[], $6::bigint[])`,
    cols(boards, bKeys));

  // Continue numbering after the copied ids.
  await client.query("SELECT setval(pg_get_serial_sequence('roster.snapshots', 'id'), (SELECT max(id) FROM roster.snapshots))");
  await client.query("COMMIT");

  const { rows: [c] } = await client.query(
    `SELECT (SELECT count(*) FROM roster.snapshots)::int AS snapshots,
            (SELECT count(*) FROM roster.member_snapshots)::int AS members,
            (SELECT count(*) FROM roster.kingdom_alliances)::int AS boards`);
  console.log(`Postgres now: ${c.snapshots} snapshots, ${c.members} member rows, ${c.boards} board rows`);
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(`Migration failed: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
} finally {
  client.release();
  await closeDb();
}
