// Shared by the collection scripts: flatten roster responses and store one alliance snapshot.
import type pg from "pg";
import { KID, type TrackedAlliance } from "./config.ts";
import type { ApiAlliance, ApiMember } from "./mightpulse.ts";
import { compactGovGear, compactHeroes, compactRanks, compactTroops, hashOf, packRanks } from "./profile.ts";
import { saveAvatars } from "./avatars.ts";
import { checkRoster } from "./guard.ts";

export const int = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

export type FullMember = ApiMember & {
  vip?: number | null; x?: number | null; y?: number | null;
  shield_endtime?: number | string | null; burn_endtime?: number | string | null;
  heroes?: unknown[]; ranks?: unknown; gov_gear?: unknown; troops?: unknown;
};

// Members come either flat (roster / members_base) or as full profiles with the player nested under
// `player` and alliance rank on the outside. Flatten both, merging by uid (later sources win).
export function mergeMembers(a: ApiAlliance): FullMember[] {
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


/** API timestamps (Unix seconds or milliseconds, or ISO text) as ISO, or null. */
export function isoTime(v: unknown): string | null {
  if (typeof v === "string" && v && Number.isNaN(Number(v))) { const t = Date.parse(v); return Number.isNaN(t) ? null : new Date(t).toISOString(); }
  const n = int(v);
  if (!n || n <= 0) return null;
  return new Date(n < 1e12 ? n * 1000 : n).toISOString();
}

/** A Postgres array literal ({1,2,NULL} / {"a","b"}) for passing an array per row through unnest; null stays null. */
export function pgArray(xs: (string | number | null)[] | null | undefined): string | null {
  if (!xs) return null;
  return `{${xs.map((x) => (x == null ? "NULL" : typeof x === "number" ? String(x) : `"${x.replace(/["\\]/g, (c) => `\\${c}`)}"`)).join(",")}}`;
}

export type BoardRowIn = { rank: number; aid?: number; abbr?: string; name?: string; score?: number };

/**
 * Store one snapshot of a tracked alliance. `kind` is "full" for the daily run with hero/gear/troop
 * profiles, "roster" for the hourly basic roster (power, TC, kills, rank only). Throws if the data is
 * scrambled (lib/guard.ts).
 */
export async function store(pool: pg.Pool, t: TrackedAlliance, alliance: ApiAlliance, members: FullMember[],
  boardRows: BoardRowIn[], takenAt: string, kind: "full" | "roster"): Promise<number> {
  const info = alliance.alliance ?? {};
  await checkRoster(pool, "ours", t.aid, takenAt, members);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [{ id: sid }] } = await client.query<{ id: number }>(
      `INSERT INTO roster.snapshots (kind, taken_at, kid, tag, abbr, aid, alliance_name, alliance_power, member_count,
         power_rank, leader_name, members_fresh, members_pending)
       VALUES ($13,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [takenAt, KID, t.tag, info.abbr ?? null, int(info.aid), info.name ?? null, int(info.power),
        int(info.count) ?? members.length, int(info.power_rank), info.leader_name ?? null,
        int(alliance.members_fresh), int(alliance.members_pending), kind]);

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
        members.map(() => null)]); // avatars live once per player in roster.avatars
    await saveAvatars(client, members);

    await storeProfiles(client, "ours", sid, members, takenAt);

    await client.query(
      `INSERT INTO roster.kingdom_alliances (snapshot_id, rank, aid, abbr, name, score)
       SELECT $1, * FROM unnest($2::int[], $3::bigint[], $4::text[], $5::text[], $6::bigint[])
       ON CONFLICT (snapshot_id, aid) DO NOTHING`,
      [sid, boardRows.map((r) => r.rank), boardRows.map((r) => r.aid), boardRows.map((r) => r.abbr ?? null),
        boardRows.map((r) => r.name ?? null), boardRows.map((r) => int(r.score))]);

    await recordChanges(client, "ours", t.aid, sid);
    await client.query("COMMIT");
    return sid;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}


/**
 * Full profiles: each distinct hero lineup, gear set and troop mix goes to profile_blobs once;
 * ranks are stored as number arrays. Every profiled member gets a row in member_profiles (ours) or
 * watch_profiles (other alliances). Returns how many members had a profile.
 */
export async function storeProfiles(client: pg.PoolClient, table: "ours" | "watch", sid: number,
  members: FullMember[], takenAt: string): Promise<number> {
  const profiled = members.filter((m) => m.heroes || m.ranks || m.gov_gear || m.troops);
  if (profiled.length) {
    const blobs = new Map<string, { kind: string; data: unknown }>();
    const boardNames = new Map<number, string>();
    const keep = (kind: string, data: unknown) => { const h = hashOf(data); blobs.set(h, { kind, data }); return h; };
    const rows = profiled.map((m) => {
      const heroes = m.heroes ? compactHeroes(m.heroes as never[]) : null;
      const gear = m.gov_gear ? compactGovGear(m.gov_gear) : null;
      const troops = compactTroops(m.troops);
      const ranks = packRanks(compactRanks(m.ranks));
      for (const [t, n] of ranks?.names ?? []) boardNames.set(t, n);
      return {
        m, hidden: gear ? gear.hidden : null, ranks,
        hh: heroes?.length ? keep("heroes", heroes) : null,
        gh: gear && !gear.hidden ? keep("gov_gear", gear.items) : null,
        th: troops ? keep("troops", troops) : null,
      };
    });
    if (boardNames.size) await client.query(
      `INSERT INTO roster.board_names (type, name) SELECT * FROM unnest($1::smallint[], $2::text[])
       ON CONFLICT (type) DO UPDATE SET name = EXCLUDED.name WHERE roster.board_names.name <> EXCLUDED.name`,
      [[...boardNames.keys()], [...boardNames.values()]]);
    await client.query(
      `INSERT INTO roster.profile_blobs (hash, kind, data, first_seen)
       SELECT h, k, d::jsonb, $4 FROM unnest($1::text[], $2::text[], $3::text[]) AS t(h, k, d)
       ON CONFLICT (hash) DO NOTHING`,
      [[...blobs.keys()], [...blobs.values()].map((b) => b.kind), [...blobs.values()].map((b) => JSON.stringify(b.data)), takenAt]);
    await client.query(
      `INSERT INTO ${table === "ours" ? "roster.member_profiles" : "roster.watch_profiles"} (snapshot_id, uid, vip, x, y, heroes_hash, gov_gear_hash, troops_hash, gov_gear_hidden,
         board_types, board_ranks, board_values, board_labels, shield_until, burn_until)
       SELECT $1, uid, vip, x, y, hh, gh, th, hidden, bt::smallint[], br::int[], bv::bigint[], bl::text[], shield, burn
       FROM unnest($2::bigint[], $3::int[], $4::int[], $5::int[], $6::text[], $7::text[], $8::text[], $9::bool[],
         $10::text[], $11::text[], $12::text[], $13::text[], $14::timestamptz[], $15::timestamptz[])
         AS t(uid, vip, x, y, hh, gh, th, hidden, bt, br, bv, bl, shield, burn)
       ON CONFLICT (snapshot_id, uid) DO NOTHING`,
      // Array columns go through unnest as Postgres array literals (unnest can't take arrays of arrays).
      [sid, rows.map((r) => r.m.uid), rows.map((r) => int(r.m.vip)), rows.map((r) => int(r.m.x)), rows.map((r) => int(r.m.y)),
        rows.map((r) => r.hh), rows.map((r) => r.gh), rows.map((r) => r.th), rows.map((r) => r.hidden),
        rows.map((r) => pgArray(r.ranks?.types)), rows.map((r) => pgArray(r.ranks?.ranks)), rows.map((r) => pgArray(r.ranks?.values)),
        rows.map((r) => pgArray(r.ranks?.labels)),
        rows.map((r) => isoTime(r.m.shield_endtime)), rows.map((r) => isoTime(r.m.burn_endtime))]);
  }

  return profiled.length;
}


/**
 * Store one roster of another alliance (roster.watch_*): "hourly" and "daily" are basic rosters of our
 * kingdom's alliances, "full" adds every member's full profile (roster.watch_profiles). `kid` is the
 * alliance's kingdom (ours unless it's a KvK opponent's). Returns the number of members; throws if the
 * data is scrambled (lib/guard.ts).
 */
export async function storeWatched(pool: pg.Pool, aid: number, a: ApiAlliance, takenAt: string,
  kind: "hourly" | "daily" | "full" = "hourly", kid: number = KID): Promise<number> {
  const info = a.alliance ?? {};
  const members = mergeMembers(a);
  await checkRoster(pool, "watch", aid, takenAt, members);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [{ id }] } = await client.query<{ id: number }>(
      `INSERT INTO roster.watch_snapshots (taken_at, aid, abbr, name, power, member_count, power_rank, leader_name, kind, kid)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [takenAt, aid, info.abbr ?? null, info.name ?? null, int(info.power), int(info.count) ?? members.length,
        int(info.power_rank), info.leader_name ?? null, kind, kid]);
    await client.query(
      `INSERT INTO roster.watch_members (snapshot_id, uid, governor_id, nick_name, power, town_center_level, kills,
         alliance_rank, avatar_url)
       SELECT $1, * FROM unnest($2::bigint[], $3::bigint[], $4::text[], $5::bigint[], $6::int[], $7::bigint[],
         $8::int[], $9::text[])
       ON CONFLICT (snapshot_id, uid) DO NOTHING`,
      [id, members.map((m) => m.uid), members.map((m) => int(m.governor_id)), members.map((m) => m.nick_name ?? null),
        members.map((m) => int(m.power)), members.map((m) => int(m.town_center_level)), members.map((m) => int(m.kills)),
        members.map((m) => int(m.alliance_rank)), members.map(() => null)]); // avatars: roster.avatars
    await saveAvatars(client, members);
    if (kind === "full") await storeProfiles(client, "watch", id, members, takenAt);
    await recordChanges(client, "watch", aid, id);
    await client.query("COMMIT");
    return members.length;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Only compare with a previous roster this recent; older gaps would show stale joins/leaves. */
const MAX_GAP_MS = 36 * 3_600_000;

/**
 * Record joins and leaves between an alliance's newest roster snapshot and the one before it.
 * `table` picks ours (roster.snapshots/member_snapshots) or another top alliance (roster.watch_*).
 */
export async function recordChanges(q: pg.Pool | pg.PoolClient, table: "ours" | "watch", aid: number, sid: number): Promise<number> {
  const [snaps, members] = table === "ours"
    ? ["roster.snapshots", "roster.member_snapshots"] : ["roster.watch_snapshots", "roster.watch_members"];
  const { rows: [cur] } = await q.query<{ taken_at: string; abbr: string | null }>(
    `SELECT taken_at, abbr FROM ${snaps} WHERE id = $1`, [sid]);
  if (!cur) return 0;
  const { rows: [prev] } = await q.query<{ id: number; taken_at: string; abbr: string | null }>(
    `SELECT id, taken_at, abbr FROM ${snaps} WHERE aid = $1 AND taken_at < $2 ORDER BY taken_at DESC LIMIT 1`, [aid, cur.taken_at]);
  if (!prev || Date.parse(cur.taken_at) - Date.parse(prev.taken_at) > MAX_GAP_MS) return 0;
  const { rowCount } = await q.query(
    `WITH a AS (SELECT uid, nick_name, power FROM ${members} WHERE snapshot_id = $1),
          b AS (SELECT uid, nick_name, power FROM ${members} WHERE snapshot_id = $2)
     INSERT INTO roster.roster_changes (at, prev_at, aid, abbr, uid, kind, nick_name, power)
     SELECT $3::timestamptz, $4::timestamptz, $5::bigint, $6::text, b.uid, 'join', b.nick_name, b.power
       FROM b WHERE b.uid NOT IN (SELECT uid FROM a)
     UNION ALL
     SELECT $3::timestamptz, $4::timestamptz, $5::bigint, $7::text, a.uid, 'leave', a.nick_name, a.power
       FROM a WHERE a.uid NOT IN (SELECT uid FROM b)
     ON CONFLICT DO NOTHING`,
    [prev.id, sid, cur.taken_at, prev.taken_at, aid, cur.abbr, prev.abbr ?? cur.abbr]);
  return rowCount ?? 0;
}

/** One-time fill of roster_changes from the snapshots already stored (runs while the table is empty). */
export async function backfillChanges(pool: pg.Pool): Promise<number> {
  const { rows: [{ n }] } = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM roster.roster_changes");
  if (n) return 0;
  let total = 0;
  for (const [table, snaps] of [["ours", "roster.snapshots"], ["watch", "roster.watch_snapshots"]] as const) {
    const { rows } = await pool.query<{ id: number; aid: number }>(`SELECT id, aid FROM ${snaps} WHERE aid IS NOT NULL ORDER BY taken_at`);
    for (const r of rows) total += await recordChanges(pool, table, Number(r.aid), r.id);
  }
  return total;
}
