// One-time data migrations, run by db() right after the schema. Each runs once (recorded in
// roster.migrations) inside a transaction holding an advisory lock, so app instances and collection
// jobs starting together can't run one twice. Old columns are emptied, not dropped, so code that is
// still running the previous version keeps working until it's replaced.
import type pg from "pg";
import { hashOf } from "./profile.ts";
import { setAside } from "./guard.ts";
import { BOARDS } from "./boards.ts";
import { KID } from "./config.ts";
import { STAT_COLUMNS, STATS_FROM_JSON } from "./kingdomStats.ts";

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
  {
    // MightPulse served random power, Town Center, VIP, positions and gear for every player from about
    // 07:00 UTC on 2026-12-21; the first good data after it is from 17:20 (nothing was collected
    // between 12:29 and then). Take everything from that window out of the history, with full copies
    // in roster.rejected. Joins and leaves were right, so they stay; only their power is corrected.
    name: "2026-12-22-scrambled-data",
    run: async (c) => {
      const from = "2026-12-21T06:45:00Z", to = "2026-12-21T17:00:00Z";
      const reason = "MightPulse served scrambled values, 2026-12-21";
      const win = [from, to];
      for (const [table, snaps] of [["ours", "roster.snapshots"], ["watch", "roster.watch_snapshots"]] as const) {
        const { rows } = await c.query<{ id: number }>(`SELECT id FROM ${snaps} WHERE taken_at >= $1 AND taken_at < $2`, win);
        const n = await setAside(c, table, rows.map((r) => r.id), reason);
        console.log(`scrambled data: ${n} rosters set aside from ${snaps}`);
      }
      const copy = (table: string, where: string) => c.query(
        `INSERT INTO roster.rejected (source, reason, data)
         SELECT '${table}', $3, jsonb_agg(to_jsonb(t)) FROM ${table} t WHERE ${where} HAVING count(*) > 0`, [...win, reason]);
      for (const [table, at] of [["roster.player_days", "seen_at"], ["roster.outside_snapshots", "taken_at"], ["roster.cities", "seen_at"]]) {
        const where = `t.${at} >= $1 AND t.${at} < $2`;
        await copy(table, where);
        const { rowCount } = await c.query(`DELETE FROM ${table} t WHERE ${where}`, win);
        console.log(`scrambled data: ${rowCount} rows set aside from ${table}`);
      }

      // City moves into, within and back out of the window: keep one only if the city really ended up
      // somewhere else than it was before.
      const moves = "((t.at >= $1 AND t.at < $2) OR (t.prev_at >= $1 AND t.prev_at < $2))";
      await copy("roster.city_moves", moves);
      const { rows: [m] } = await c.query<{ gone: number; kept: number }>(
        `WITH gone AS (DELETE FROM roster.city_moves t WHERE ${moves} RETURNING *),
         net AS (SELECT uid, max(at) AS at, min(prev_at) AS prev_at,
             (array_agg(from_x ORDER BY at))[1] AS from_x, (array_agg(from_y ORDER BY at))[1] AS from_y,
             (array_agg(to_x ORDER BY at DESC))[1] AS to_x, (array_agg(to_y ORDER BY at DESC))[1] AS to_y
           FROM gone GROUP BY uid)
         SELECT (SELECT count(*)::int FROM gone) AS gone,
           (SELECT count(*)::int FROM net WHERE at >= $2 AND (from_x, from_y) IS DISTINCT FROM (to_x, to_y)) AS kept`, win);
      await c.query(
        `INSERT INTO roster.city_moves (uid, at, prev_at, from_x, from_y, to_x, to_y)
         SELECT uid, at, prev_at, from_x, from_y, to_x, to_y FROM (
           SELECT (r->>'uid')::bigint AS uid, max((r->>'at')::timestamptz) AS at, min((r->>'prev_at')::timestamptz) AS prev_at,
             (array_agg((r->>'from_x')::int ORDER BY (r->>'at')::timestamptz))[1] AS from_x,
             (array_agg((r->>'from_y')::int ORDER BY (r->>'at')::timestamptz))[1] AS from_y,
             (array_agg((r->>'to_x')::int ORDER BY (r->>'at')::timestamptz DESC))[1] AS to_x,
             (array_agg((r->>'to_y')::int ORDER BY (r->>'at')::timestamptz DESC))[1] AS to_y
           FROM roster.rejected j, jsonb_array_elements(j.data) r
           WHERE j.source = 'roster.city_moves' AND j.reason = $2 GROUP BY 1) net
         WHERE at >= $1 AND (from_x, from_y) IS DISTINCT FROM (to_x, to_y)`, [to, reason]);
      console.log(`scrambled data: ${m.gone} city moves set aside, ${m.kept} real ones put back`);

      // Joins seen in the window, and leaves measured against a roster from it, carry a random power:
      // use the player's nearest good reading instead.
      const changes = "((t.at >= $1 AND t.at < $2 AND t.kind = 'join') OR (t.prev_at >= $1 AND t.prev_at < $2 AND t.kind = 'leave'))";
      await copy("roster.roster_changes", changes);
      const { rowCount } = await c.query(
        `UPDATE roster.roster_changes t SET power = (
           SELECT power FROM (
             SELECT m.power, s.taken_at FROM roster.watch_members m JOIN roster.watch_snapshots s ON s.id = m.snapshot_id WHERE m.uid = t.uid
             UNION ALL SELECT m.power, s.taken_at FROM roster.member_snapshots m JOIN roster.snapshots s ON s.id = m.snapshot_id WHERE m.uid = t.uid
             UNION ALL SELECT d.power, d.seen_at FROM roster.player_days d WHERE d.uid = t.uid) x
           WHERE power IS NOT NULL AND taken_at BETWEEN t.at - interval '7 days' AND t.at + interval '7 days'
           ORDER BY abs(extract(epoch FROM taken_at - t.at)) LIMIT 1)
         WHERE ${changes}`, win);
      console.log(`scrambled data: power corrected on ${rowCount} joins and leaves`);
    },
  },
  {
    // Start the leaderboard and kingdom histories from what's already stored: 13 boards from the ranks in
    // member profiles, the two power boards and the kingdom stats from the neighbours job.
    name: "2026-12-22-leaderboard-history",
    run: async (c) => {
      const day = "((a.taken_at AT TIME ZONE 'UTC') - interval '12 hours')::date";
      await c.query(
        `INSERT INTO roster.leaderboards (board, day, taken_at, ranks, entities, scores)
         SELECT board, day, max(taken_at), array_agg(rank ORDER BY rank, score DESC), array_agg(uid ORDER BY rank, score DESC), array_agg(score ORDER BY rank, score DESC)
         FROM (SELECT DISTINCT ON (b.key, ${day}, a.uid) b.key AS board, ${day} AS day, a.uid, a.taken_at, t.rank, t.score
               FROM roster.all_profiles a, unnest(a.board_types, a.board_ranks, a.board_values) AS t(type, rank, score)
               JOIN unnest($1::text[], $2::int[]) AS b(key, type) ON b.type = t.type
               WHERE (a.kid IS NULL OR a.kid = $3) AND t.rank IS NOT NULL AND t.score IS NOT NULL
               ORDER BY b.key, ${day}, a.uid, a.taken_at DESC) x
         WHERE rank BETWEEN 1 AND 100 GROUP BY board, day
         ON CONFLICT (board, day) DO NOTHING`,
        [BOARDS.map((b) => b.key), BOARDS.map((b) => b.type), KID]);
      await c.query(
        `INSERT INTO roster.leaderboards (board, day, taken_at, ranks, entities, scores)
         SELECT b.board, b.day, max(k.taken_at), array_agg(b.rank ORDER BY b.rank), array_agg(b.entity ORDER BY b.rank), array_agg(b.score ORDER BY b.rank)
         FROM roster.kingdom_board_rows b JOIN roster.kingdom_days k USING (kid, day)
         WHERE b.kid = $1 AND b.entity IS NOT NULL AND b.score IS NOT NULL GROUP BY b.board, b.day
         ON CONFLICT (board, day) DO UPDATE SET taken_at = excluded.taken_at, ranks = excluded.ranks, entities = excluded.entities, scores = excluded.scores`, [KID]);
      await c.query(
        `INSERT INTO roster.kingdom_stats (kid, day, taken_at, opened_on, ${STAT_COLUMNS.join(", ")})
         SELECT kid, day, taken_at, opened_on, ${STATS_FROM_JSON} FROM roster.kingdom_days
         WHERE data IS NOT NULL AND opened_on IS NOT NULL AND data->>'gov_power' IS NOT NULL
         ON CONFLICT (kid, day) DO NOTHING`);
      await c.query(
        `INSERT INTO roster.kingdom_tops (kid, day, board, n, top1, top10, total)
         SELECT kid, day, board, count(*), max(score), sum(score) FILTER (WHERE rank <= 10), sum(score)
         FROM roster.kingdom_board_rows WHERE score IS NOT NULL GROUP BY kid, day, board ON CONFLICT DO NOTHING`);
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
