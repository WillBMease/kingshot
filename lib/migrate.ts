// One-time data migrations, run by db() right after the schema. Each runs once (recorded in
// roster.migrations) inside a transaction holding an advisory lock, so app instances and collection
// jobs starting together can't run one twice. Old columns are emptied, not dropped, so code that is
// still running the previous version keeps working until it's replaced.
import type pg from "pg";
import { hashOf } from "./profile.ts";

const LOCK = 7_402_611; // arbitrary, shared by every migration

type Migration = { name: string; run: (c: pg.PoolClient) => Promise<void> };

export const MIGRATIONS: Migration[] = [
  {
    // Repeated values moved out of history rows into tables kept once: see the schema notes in db.ts.
    name: "2026-12-07-compact-storage",
    run: async (c) => {
      // 1. Avatars: each player's latest, then emptied from history rows.
      await c.query(`
        INSERT INTO roster.avatars (uid, avatar_url, updated_at)
        SELECT DISTINCT ON (uid) uid, avatar_url, at FROM (
          SELECT m.uid, m.avatar_url, s.taken_at AS at FROM roster.member_snapshots m JOIN roster.snapshots s ON s.id = m.snapshot_id WHERE m.avatar_url IS NOT NULL
          UNION ALL SELECT m.uid, m.avatar_url, s.taken_at FROM roster.watch_members m JOIN roster.watch_snapshots s ON s.id = m.snapshot_id WHERE m.avatar_url IS NOT NULL
          UNION ALL SELECT uid, avatar_url, taken_at FROM roster.outside_snapshots WHERE avatar_url IS NOT NULL
          UNION ALL SELECT uid, avatar_url, seen_at FROM roster.player_days WHERE avatar_url IS NOT NULL
        ) x ORDER BY uid, at DESC
        ON CONFLICT (uid) DO NOTHING`);
      for (const t of ["member_snapshots", "watch_members", "outside_snapshots"])
        await c.query(`UPDATE roster.${t} SET avatar_url = NULL WHERE avatar_url IS NOT NULL`);

      // 2. Player history: identity, name runs and alliance tags kept once; rows keep only the numbers,
      //    and rows identical to the player's previous one are dropped.
      await c.query(`
        UPDATE roster.players p SET nick_name = l.nick_name, governor_id = l.governor_id, kid = l.kid
        FROM (SELECT DISTINCT ON (uid) uid, nick_name, governor_id, kid FROM roster.player_days ORDER BY uid, day DESC) l
        WHERE p.uid = l.uid`);
      await c.query(`
        INSERT INTO roster.player_names (uid, name, first_day, last_day)
        SELECT uid, nick_name, min(day), max(day) FROM roster.player_days WHERE nick_name IS NOT NULL GROUP BY uid, nick_name
        ON CONFLICT (uid, first_day) DO NOTHING`);
      await c.query(`
        INSERT INTO roster.alliance_names (aid, abbr, name, updated_at)
        SELECT DISTINCT ON (aid) aid, abbr, name, at FROM (
          SELECT aid, abbr, alliance_name AS name, seen_at AS at FROM roster.player_days WHERE aid IS NOT NULL
          UNION ALL SELECT aid, abbr, name, taken_at FROM roster.watch_snapshots
        ) x ORDER BY aid, at DESC
        ON CONFLICT (aid) DO NOTHING`);
      await c.query(`
        UPDATE roster.player_days SET governor_id = NULL, nick_name = NULL, kid = NULL, abbr = NULL, alliance_name = NULL, avatar_url = NULL
        WHERE governor_id IS NOT NULL OR nick_name IS NOT NULL OR kid IS NOT NULL OR abbr IS NOT NULL OR alliance_name IS NOT NULL OR avatar_url IS NOT NULL`);
      await c.query(`
        DELETE FROM roster.player_days d USING (
          SELECT uid, day, ROW(aid, alliance_rank, power, town_center_level, kills, vip, x, y)
                 IS NOT DISTINCT FROM lag(ROW(aid, alliance_rank, power, town_center_level, kills, vip, x, y)) OVER (PARTITION BY uid ORDER BY day) AS same
          FROM roster.player_days) s
        WHERE d.uid = s.uid AND d.day = s.day AND s.same`);

      // 3. Leaderboard ranks: JSON → number arrays, names once in board_names.
      await c.query(`
        INSERT INTO roster.board_names (type, name)
        SELECT DISTINCT ON ((b->>'type')::smallint) (b->>'type')::smallint, b->>'name'
        FROM roster.member_profiles p, jsonb_array_elements(p.ranks->'boards') b
        WHERE b->>'type' IS NOT NULL AND b->>'name' IS NOT NULL ORDER BY 1
        ON CONFLICT (type) DO NOTHING`);
      await c.query(`
        UPDATE roster.member_profiles p SET board_types = x.t, board_ranks = x.r, board_values = x.v,
          board_labels = CASE WHEN x.labelled THEN x.l END, ranks = NULL
        FROM (
          SELECT q.snapshot_id, q.uid,
                 array_agg((e.b->>'type')::smallint ORDER BY e.o) AS t,
                 array_agg(round((e.b->>'rank')::numeric)::int ORDER BY e.o) AS r,
                 array_agg(round((e.b->>'value')::numeric)::bigint ORDER BY e.o) AS v,
                 array_agg(e.b->>'label' ORDER BY e.o) AS l, bool_or(e.b->>'label' IS NOT NULL) AS labelled
          FROM roster.member_profiles q, jsonb_array_elements(q.ranks->'boards') WITH ORDINALITY AS e(b, o)
          WHERE e.b->>'type' IS NOT NULL GROUP BY q.snapshot_id, q.uid
        ) x
        WHERE p.snapshot_id = x.snapshot_id AND p.uid = x.uid`);
      await c.query("UPDATE roster.member_profiles SET ranks = NULL WHERE ranks IS NOT NULL AND board_types IS NOT NULL");

      // 4. Re-key hero lineups and gear sets under the canonical hash new writes use (so they dedupe
      //    against each other), move troops into blobs, then drop blobs nothing points at any more.
      const { rows: blobRows } = await c.query<{ hash: string; data: unknown }>("SELECT hash, data FROM roster.profile_blobs");
      const old = new Map(blobRows.map((b) => [b.hash, b.data]));
      const { rows: profiles } = await c.query<{ snapshot_id: number; uid: number; heroes_hash: string | null; gov_gear_hash: string | null; troops: unknown }>(
        `SELECT snapshot_id, uid, heroes_hash, gov_gear_hash, troops FROM roster.member_profiles
         WHERE heroes_hash IS NOT NULL OR gov_gear_hash IS NOT NULL OR troops IS NOT NULL`);
      const fresh = new Map<string, { kind: string; data: unknown }>();
      const keep = (kind: string, data: unknown) => { const h = hashOf(data); fresh.set(h, { kind, data }); return h; };
      const upd = profiles.map((p) => {
        const heroes = p.heroes_hash ? old.get(p.heroes_hash) : undefined;
        const gear = p.gov_gear_hash ? old.get(p.gov_gear_hash) : undefined;
        return {
          sid: p.snapshot_id, uid: p.uid,
          heroes: heroes !== undefined ? keep("heroes", heroes) : p.heroes_hash,
          gear: gear !== undefined ? keep("gov_gear", gear) : p.gov_gear_hash,
          troops: p.troops ? keep("troops", p.troops) : null,
        };
      });
      if (fresh.size) await c.query(
        `INSERT INTO roster.profile_blobs (hash, kind, data) SELECT h, k, d::jsonb FROM unnest($1::text[], $2::text[], $3::text[]) AS t(h, k, d)
         ON CONFLICT (hash) DO NOTHING`,
        [[...fresh.keys()], [...fresh.values()].map((b) => b.kind), [...fresh.values()].map((b) => JSON.stringify(b.data))]);
      if (upd.length) await c.query(
        `UPDATE roster.member_profiles p SET
           heroes_hash = t.heroes, gov_gear_hash = t.gear, troops_hash = COALESCE(t.troops, p.troops_hash), troops = CASE WHEN t.troops IS NOT NULL THEN NULL ELSE p.troops END
         FROM unnest($1::bigint[], $2::bigint[], $3::text[], $4::text[], $5::text[]) AS t(sid, uid, heroes, gear, troops)
         WHERE p.snapshot_id = t.sid AND p.uid = t.uid`,
        [upd.map((u) => u.sid), upd.map((u) => u.uid), upd.map((u) => u.heroes), upd.map((u) => u.gear), upd.map((u) => u.troops)]);
      await c.query(`
        DELETE FROM roster.profile_blobs b WHERE NOT EXISTS (
          SELECT 1 FROM roster.member_profiles p
          WHERE p.heroes_hash = b.hash OR p.gov_gear_hash = b.hash OR p.troops_hash = b.hash)`);
    },
  },
];

export async function migrate(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ name: string }>("SELECT name FROM roster.migrations");
  const done = new Set(rows.map((r) => r.name));
  const todo = MIGRATIONS.filter((m) => !done.has(m.name));
  if (!todo.length) return;
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock($1)", [LOCK]);
    for (const m of todo) {
      const { rowCount } = await c.query("SELECT 1 FROM roster.migrations WHERE name = $1", [m.name]);
      if (rowCount) continue; // another process finished it while we waited for the lock
      await m.run(c);
      await c.query("INSERT INTO roster.migrations (name) VALUES ($1)", [m.name]);
      console.log(`migration ${m.name}: done`);
    }
    await c.query("COMMIT");
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    c.release();
  }
}
