// One-time copy of every roster.* table from the local database to another one (e.g. Neon).
//   npm run copy-db                                   # local Postgres -> DATABASE_URL (e.g. Neon, from .env.local)
//   TARGET_DATABASE_URL='postgresql://...' npm run copy-db   # or name the target explicitly
//   add -- --force to copy into a target that already has snapshots (its roster tables are emptied first)
// Source is SOURCE_DATABASE_URL (default: local Postgres). Rows go across as JSON, so no pg_dump is needed.
import pg from "pg";
import { SCHEMA } from "../lib/db.ts";

const LOCAL = "postgresql://localhost:5432/kingshot";
const source = process.env.SOURCE_DATABASE_URL ?? LOCAL;
const target = process.env.TARGET_DATABASE_URL ?? process.env.DATABASE_URL;
if (!target) throw new Error("Set TARGET_DATABASE_URL (or DATABASE_URL) to the database to copy into");
if (target === source) throw new Error("source and target are the same database");
const force = process.argv.includes("--force");

// Parents before children (foreign keys).
const TABLES = [
  "snapshots", "member_snapshots", "profile_blobs", "member_profiles", "kingdom_alliances", "runs",
  "events", "event_boards", "event_rows", "kvk_matchups", "kvk_days", "kvk_ranks", "calendar",
];
const SERIALS: Record<string, string> = { snapshots: "id", runs: "id" };

const src = new pg.Pool({ connectionString: source, max: 2 });
const dst = new pg.Pool({ connectionString: target, max: 2 });
try {
  await dst.query(SCHEMA);
  const { rows: [{ n }] } = await dst.query<{ n: number }>("SELECT count(*)::int AS n FROM roster.snapshots");
  if (n && !force) throw new Error(`target already has ${n} snapshots; rerun with --force to replace them`);
  if (force) await dst.query(`TRUNCATE ${TABLES.map((t) => `roster.${t}`).join(", ")} CASCADE`);

  for (const t of TABLES) {
    const { rows } = await src.query(`SELECT * FROM roster.${t}`);
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      await dst.query(`INSERT INTO roster.${t} SELECT * FROM json_populate_recordset(NULL::roster.${t}, $1::json)`, [JSON.stringify(chunk)]);
    }
    if (SERIALS[t])
      await dst.query(`SELECT setval(pg_get_serial_sequence('roster.${t}', '${SERIALS[t]}'), GREATEST((SELECT max(${SERIALS[t]}) FROM roster.${t}), 1))`);
    console.log(`${t}: ${rows.length} rows`);
  }
  console.log("done");
} finally {
  await src.end();
  await dst.end();
}
