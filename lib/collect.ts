// Shared by the collection scripts: flatten roster responses and store one alliance snapshot.
import type pg from "pg";
import { KID, type TrackedAlliance } from "./config.ts";
import type { ApiAlliance, ApiMember } from "./mightpulse.ts";
import { compactGovGear, compactHeroes, compactRanks, compactTroops, hashOf } from "./profile.ts";

export const int = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

export type FullMember = ApiMember & {
  vip?: number | null; x?: number | null; y?: number | null;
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


export type BoardRowIn = { rank: number; aid?: number; abbr?: string; name?: string; score?: number };

/**
 * Store one snapshot of a tracked alliance. `kind` is "full" for the daily run with hero/gear/troop
 * profiles, "roster" for the hourly basic roster (power, TC, kills, rank only).
 */
export async function store(pool: pg.Pool, t: TrackedAlliance, alliance: ApiAlliance, members: FullMember[],
  boardRows: BoardRowIn[], takenAt: string, kind: "full" | "roster"): Promise<number> {
  const info = alliance.alliance ?? {};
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


