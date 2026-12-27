// Postgres storage for roster snapshots. Tables live in their own `roster` schema so they can't
// collide with anything else in the database. Shared by the Next.js app and scripts/, so imports
// stay relative with .ts extensions.
import pg from "pg";

// No user in the default URL: Postgres falls back to the macOS login name.
export const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://localhost:5432/kingshot";

// bigint (power, ids) and timestamptz come back as strings/Dates by default. Power stays far
// below 2^53, so plain numbers are safe; timestamps become ISO strings like the rest of the code uses.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString());

export const SCHEMA = `
CREATE SCHEMA IF NOT EXISTS roster;
CREATE TABLE IF NOT EXISTS roster.snapshots (
  id bigserial PRIMARY KEY,
  taken_at timestamptz NOT NULL,
  kid integer NOT NULL,
  tag text NOT NULL,
  aid bigint,
  alliance_name text,
  alliance_power bigint,
  member_count integer,
  power_rank integer,
  leader_name text,
  members_fresh integer,
  members_pending integer
);
-- The in-game tag at the time (it can differ from \`tag\`, our permanent name). Older snapshots were
-- fetched by tag, so theirs was the same.
ALTER TABLE roster.snapshots ADD COLUMN IF NOT EXISTS abbr text;
-- 'full': the daily run with hero/gear/troop profiles. 'roster': the hourly basic roster.
ALTER TABLE roster.snapshots ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'full';
UPDATE roster.snapshots SET abbr = tag WHERE abbr IS NULL;
CREATE INDEX IF NOT EXISTS snapshots_taken_at ON roster.snapshots (taken_at);
CREATE TABLE IF NOT EXISTS roster.member_snapshots (
  snapshot_id bigint NOT NULL REFERENCES roster.snapshots(id) ON DELETE CASCADE,
  uid bigint NOT NULL,
  governor_id bigint,
  nick_name text,
  power bigint,
  town_center_level integer,
  kills bigint,
  alliance_rank integer,
  alliance_rank_label text,
  avatar_url text,
  PRIMARY KEY (snapshot_id, uid)
);
CREATE INDEX IF NOT EXISTS member_snapshots_uid ON roster.member_snapshots (uid);
-- Members who were in a tracked alliance recently but aren't in any tracked roster today, looked up
-- one by one so their history continues while they're away (left, kicked, helping another alliance).
-- aid/alliance_* is where they are now (null = no alliance).
CREATE TABLE IF NOT EXISTS roster.outside_snapshots (
  taken_at timestamptz NOT NULL,
  uid bigint NOT NULL,
  governor_id bigint,
  nick_name text,
  power bigint,
  town_center_level integer,
  kills bigint,
  avatar_url text,
  kid integer,
  aid bigint,
  alliance_abbr text,
  alliance_name text,
  alliance_rank integer,
  PRIMARY KEY (uid, taken_at)
);
-- The other top alliances of the kingdom (top 15 by power, besides the tracked ones), refreshed hourly
-- with their basic roster so members moving between alliances stay visible. Keyed by alliance id.
CREATE TABLE IF NOT EXISTS roster.watch_snapshots (
  id bigserial PRIMARY KEY,
  taken_at timestamptz NOT NULL,
  aid bigint NOT NULL,
  abbr text,
  name text,
  power bigint,
  member_count integer,
  power_rank integer,
  leader_name text
);
CREATE INDEX IF NOT EXISTS watch_snapshots_aid ON roster.watch_snapshots (aid, taken_at);
-- 'hourly' for the top WATCH_TOP alliances, 'daily' for the census of the rest down to CENSUS_TOP.
ALTER TABLE roster.watch_snapshots ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'hourly';
CREATE TABLE IF NOT EXISTS roster.watch_members (
  snapshot_id bigint NOT NULL REFERENCES roster.watch_snapshots(id) ON DELETE CASCADE,
  uid bigint NOT NULL,
  governor_id bigint,
  nick_name text,
  power bigint,
  town_center_level integer,
  kills bigint,
  alliance_rank integer,
  avatar_url text,
  PRIMARY KEY (snapshot_id, uid)
);
CREATE INDEX IF NOT EXISTS watch_members_uid ON roster.watch_members (uid);
-- Joins and leaves, found by comparing each new roster (ours or another top alliance) with that
-- alliance's previous one. A leave from one alliance and a join to another close together is a move.
CREATE TABLE IF NOT EXISTS roster.roster_changes (
  at timestamptz NOT NULL,            -- the snapshot that first showed the change
  prev_at timestamptz NOT NULL,       -- the snapshot before it (the change happened in between)
  aid bigint NOT NULL,
  abbr text,                          -- the alliance's in-game tag then
  uid bigint NOT NULL,
  kind text NOT NULL,                 -- 'join' | 'leave'
  nick_name text,
  power bigint,
  PRIMARY KEY (aid, uid, at, kind)
);
CREATE INDEX IF NOT EXISTS roster_changes_at ON roster.roster_changes (at);
CREATE INDEX IF NOT EXISTS roster_changes_uid ON roster.roster_changes (uid);
-- Data left out of the history because MightPulse served scrambled values (lib/guard.ts): rosters
-- refused at collection (source 'collection', kept 30 days) and full copies of rows removed later.
CREATE TABLE IF NOT EXISTS roster.rejected (
  id bigserial PRIMARY KEY,
  rejected_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL,               -- 'collection' or the table the rows came from
  taken_at timestamptz,
  aid bigint,
  reason text NOT NULL,
  data jsonb NOT NULL
);
-- Full profiles. Heroes and governor gear rarely change day to day, so each distinct version is
-- stored once in profile_blobs and member_profiles points at it by hash.
CREATE TABLE IF NOT EXISTS roster.profile_blobs (
  hash text PRIMARY KEY,
  kind text NOT NULL,           -- 'heroes' | 'gov_gear'
  data jsonb NOT NULL,
  first_seen timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS roster.member_profiles (
  snapshot_id bigint NOT NULL REFERENCES roster.snapshots(id) ON DELETE CASCADE,
  uid bigint NOT NULL,
  vip integer,
  x integer,
  y integer,
  heroes_hash text REFERENCES roster.profile_blobs(hash),
  gov_gear_hash text REFERENCES roster.profile_blobs(hash),
  gov_gear_hidden boolean,
  troops jsonb,
  ranks jsonb,
  PRIMARY KEY (snapshot_id, uid)
);
CREATE INDEX IF NOT EXISTS member_profiles_uid ON roster.member_profiles (uid);
-- When the city's peace shield and burning end, as the game reported at that capture (null = none).
ALTER TABLE roster.member_profiles ADD COLUMN IF NOT EXISTS shield_until timestamptz;
ALTER TABLE roster.member_profiles ADD COLUMN IF NOT EXISTS burn_until timestamptz;
-- Every top-100 player's city, latest lookup only (scripts/positions.ts, every 6 hours).
CREATE TABLE IF NOT EXISTS roster.cities (
  uid bigint PRIMARY KEY,
  seen_at timestamptz NOT NULL,  -- when the API's copy of this player was taken
  kid integer,
  aid bigint,
  abbr text,
  nick_name text,
  power bigint,
  town_center_level integer,
  x integer,
  y integer,
  shield_until timestamptz,
  burn_until timestamptz,
  avatar_url text
);
CREATE INDEX IF NOT EXISTS cities_aid ON roster.cities (aid);
-- A row each time a city is seen somewhere new (teleports and relocations).
CREATE TABLE IF NOT EXISTS roster.city_moves (
  uid bigint NOT NULL,
  at timestamptz NOT NULL,
  prev_at timestamptz,
  from_x integer, from_y integer, to_x integer, to_y integer,
  PRIMARY KEY (uid, at)
);
-- Every player the position pass has found (rosters, kingdom leaderboards), kept after they leave the
-- top alliances so they stay tracked. misses counts lookups in a row with no city on the map.
CREATE TABLE IF NOT EXISTS roster.players (
  uid bigint PRIMARY KEY,
  source text,                    -- where we first found them: roster or board:<slug>
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_checked timestamptz,
  last_found timestamptz,         -- last lookup with a city on the map
  misses integer NOT NULL DEFAULT 0
);
-- One row per player per tracking day from the position pass (the latest lookup that day): history
-- for any player in the kingdom, including recruits outside the alliances whose rosters we keep.
CREATE TABLE IF NOT EXISTS roster.player_days (
  uid bigint NOT NULL,
  day date NOT NULL,
  seen_at timestamptz NOT NULL,
  governor_id bigint,
  nick_name text,
  kid integer,
  aid bigint,
  abbr text,
  alliance_name text,
  alliance_rank integer,
  power bigint,
  town_center_level integer,
  kills bigint,
  vip integer,
  x integer,
  y integer,
  avatar_url text,
  PRIMARY KEY (uid, day)
);
-- Storage-saving layout (see lib/migrate.ts). Values that rarely change are kept once instead of on
-- every history row: each player's latest avatar, identity and names, each alliance's tag and name,
-- and leaderboard names. player_days keeps only the numbers, and only when something changed; its
-- old text columns (nick_name, governor_id, kid, abbr, alliance_name, avatar_url) are no longer written.
CREATE TABLE IF NOT EXISTS roster.migrations (name text PRIMARY KEY, done_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS roster.avatars (
  uid bigint PRIMARY KEY,
  avatar_url text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE roster.players ADD COLUMN IF NOT EXISTS nick_name text;
ALTER TABLE roster.players ADD COLUMN IF NOT EXISTS governor_id bigint;
ALTER TABLE roster.players ADD COLUMN IF NOT EXISTS kid integer;
-- Runs of days under one name, from the position pass (rosters keep their own names per row).
CREATE TABLE IF NOT EXISTS roster.player_names (
  uid bigint NOT NULL,
  name text NOT NULL,
  first_day date NOT NULL,
  last_day date NOT NULL,
  PRIMARY KEY (uid, first_day)
);
CREATE TABLE IF NOT EXISTS roster.alliance_names (
  aid bigint PRIMARY KEY,
  abbr text,
  name text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Leaderboard ranks as parallel number arrays instead of JSON (names once, in board_names).
CREATE TABLE IF NOT EXISTS roster.board_names (type smallint PRIMARY KEY, name text NOT NULL);
ALTER TABLE roster.member_profiles ADD COLUMN IF NOT EXISTS board_types smallint[];
ALTER TABLE roster.member_profiles ADD COLUMN IF NOT EXISTS board_ranks integer[];
ALTER TABLE roster.member_profiles ADD COLUMN IF NOT EXISTS board_values bigint[];
ALTER TABLE roster.member_profiles ADD COLUMN IF NOT EXISTS board_labels text[];
-- Troops in profile_blobs too (a handful of distinct mixes). Hero lineups stay one blob each: a lineup
-- is over 2 KB, so Postgres compresses it (about 4x), and heroes change too often for per-hero blobs to pay.
ALTER TABLE roster.member_profiles DROP COLUMN IF EXISTS hero_hashes;
ALTER TABLE roster.member_profiles ADD COLUMN IF NOT EXISTS troops_hash text;
-- The kingdom's 74 outposts, latest state only (refreshed hourly).
CREATE TABLE IF NOT EXISTS roster.outposts (
  outpost_id integer PRIMARY KEY,
  name text,
  level integer,
  x integer,
  y integer,
  buff_name text,
  buff_pct real,
  state text,
  owner_aid bigint,
  owner_abbr text,
  owner_name text,
  end_time timestamptz,
  updated_at timestamptz,
  fetched_at timestamptz NOT NULL
);
-- Every change of an outpost's owner or state between two hourly reads (captures, attacks, protection
-- ending). The first read of an outpost records nothing; history starts from there.
CREATE TABLE IF NOT EXISTS roster.outpost_changes (
  id bigserial PRIMARY KEY,
  outpost_id integer NOT NULL,
  at timestamptz NOT NULL,        -- the read that saw the change
  prev_at timestamptz NOT NULL,   -- the read before it: the change happened in between
  from_aid bigint,
  from_abbr text,
  to_aid bigint,
  to_abbr text,
  from_state text,
  to_state text
);
CREATE INDEX IF NOT EXISTS outpost_changes_at ON roster.outpost_changes (at);
CREATE INDEX IF NOT EXISTS outpost_changes_outpost ON roster.outpost_changes (outpost_id, at);
CREATE TABLE IF NOT EXISTS roster.kingdom_alliances (
  snapshot_id bigint NOT NULL REFERENCES roster.snapshots(id) ON DELETE CASCADE,
  rank integer,
  aid bigint NOT NULL,
  abbr text,
  name text,
  score bigint,
  PRIMARY KEY (snapshot_id, aid)
);
-- Outcome of every scheduled job run (snapshot, events, kvk), so the dashboard can show failures
-- wherever the job ran (laptop or GitHub Actions).
CREATE TABLE IF NOT EXISTS roster.runs (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  job text NOT NULL,
  ok boolean NOT NULL,
  message text NOT NULL
);
CREATE INDEX IF NOT EXISTS runs_job_at ON roster.runs (job, at DESC);
-- Kingdom event leaderboards (Officer Project, Armament Competition, All Out, Strongest Governor).
-- MightPulse captures each board once near the event's end and keeps the top 100.
CREATE TABLE IF NOT EXISTS roster.events (
  event_id text PRIMARY KEY,          -- {slug}:{date_key}
  kid integer NOT NULL,
  slug text NOT NULL,
  name text,
  title text,
  begin_at timestamptz,
  end_at timestamptz,
  status text,
  captured_at timestamptz,
  minutes_before_end integer,
  is_final boolean,
  note text,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS roster.event_boards (
  event_id text NOT NULL REFERENCES roster.events(event_id) ON DELETE CASCADE,
  board text NOT NULL,
  name text,
  type text,                          -- 'players' | 'kingdoms'
  scope text,
  stage integer,
  top_n integer,
  row_count integer,
  all_listed boolean,                 -- true: everyone who scored is listed
  cutoff bigint,                      -- else: the 100th score; unlisted players scored below it
  PRIMARY KEY (event_id, board)
);
CREATE TABLE IF NOT EXISTS roster.event_rows (
  event_id text NOT NULL,
  board text NOT NULL,
  rank integer NOT NULL,
  score bigint,
  uid bigint,
  governor_id bigint,
  nick_name text,
  kingdom_at_event integer,
  kingdom integer,                    -- kingdoms board rows
  cur_aid bigint,                     -- the player's alliance when we fetched the board
  cur_abbr text,
  PRIMARY KEY (event_id, board, rank),
  FOREIGN KEY (event_id, board) REFERENCES roster.event_boards(event_id, board) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS event_rows_uid ON roster.event_rows (uid);
-- Bear Trap damage rankings. The game shows them only inside the alliance and MightPulse doesn't have
-- them, so they come from in-game screenshots via scripts/bear.ts. One run per alliance, day and trap.
CREATE TABLE IF NOT EXISTS roster.bear_runs (
  id bigserial PRIMARY KEY,
  tag text NOT NULL,                  -- our permanent alliance tag (config.ts)
  aid bigint NOT NULL,
  run_on date NOT NULL,               -- game day (UTC) of the run
  trap smallint NOT NULL,             -- Trap 1 or Trap 2
  source text,                        -- the file it was imported from
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tag, run_on, trap)
);
CREATE TABLE IF NOT EXISTS roster.bear_rows (
  run_id bigint NOT NULL REFERENCES roster.bear_runs(id) ON DELETE CASCADE,
  rank integer NOT NULL,
  name text NOT NULL,                 -- as shown on the board, without the [TAG] prefix
  damage bigint NOT NULL,
  uid bigint,                         -- NULL when the name couldn't be matched to a member
  matched_by text,                    -- current | former | fuzzy | manual
  PRIMARY KEY (run_id, rank)
);
CREATE INDEX IF NOT EXISTS bear_rows_uid ON roster.bear_rows (uid);
-- The name as the screenshot reader saw it, kept so the same reading is recognised next time.
ALTER TABLE roster.bear_rows ADD COLUMN IF NOT EXISTS read_as text;
-- Wrong officer passwords, to slow down guessing (lib/officer.ts). \`who\` is a keyed hash of the address.
CREATE TABLE IF NOT EXISTS roster.login_fails (who text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS login_fails_who ON roster.login_fails (who, at);
-- KvK (needs a Mighty key): the matchup, daily prep scores and prep-point rankings for both kingdoms.
CREATE TABLE IF NOT EXISTS roster.kvk_matchups (
  season integer NOT NULL,
  kid integer NOT NULL,
  opponent integer,
  stage text,
  bye boolean,
  score bigint,
  opponent_score bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (season, kid)
);
CREATE TABLE IF NOT EXISTS roster.kvk_days (
  season integer NOT NULL,
  kid integer NOT NULL,
  day integer NOT NULL,
  name text,
  status text,
  kingdom_score bigint,
  opponent_score bigint,
  begin_at timestamptz,
  end_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (season, kid, day)
);
CREATE TABLE IF NOT EXISTS roster.kvk_ranks (
  season integer NOT NULL,
  kid integer NOT NULL,               -- our kingdom (the matchup it belongs to)
  type text NOT NULL,                 -- 'players' | 'alliances'
  phase text NOT NULL,                -- 'overall' | 'day_1'..'day_5'
  entity bigint NOT NULL,             -- uid for players, aid for alliances
  rank integer,                       -- place across both kingdoms (pair scope)
  pair_rank integer,
  score bigint,
  power bigint,
  nick_name text,
  governor_id bigint,
  row_kid integer,                    -- which kingdom this row belongs to
  aid bigint,
  abbr text,
  name text,
  avatar_url text,
  final boolean,
  updated_at timestamptz,
  PRIMARY KEY (season, kid, type, phase, entity)
);
CREATE INDEX IF NOT EXISTS kvk_ranks_entity ON roster.kvk_ranks (entity);
-- Both kingdoms' prep points every time scripts/kvk.ts runs and they've moved (about hourly): the game only
-- shows the current totals, so the pace (lib/kvkPace.ts) can't be rebuilt later.
CREATE TABLE IF NOT EXISTS roster.kvk_progress (
  season integer NOT NULL,
  kid integer NOT NULL,
  taken_at timestamptz NOT NULL,
  ours bigint NOT NULL,               -- all prep points so far
  theirs bigint NOT NULL,
  alliances jsonb,                    -- [[aid, kingdom, tag, points so far], ...] for the strongest of both kingdoms
  PRIMARY KEY (season, kid, taken_at)
);
-- The KvK plan officers make on /kvk/plan (lib/kvkPlan.ts): one per alliance, replaced on every save.
-- \`version\` stops one officer from overwriting another's changes unseen.
CREATE TABLE IF NOT EXISTS roster.kvk_plans (
  tag text PRIMARY KEY,
  plan jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  saved_at timestamptz NOT NULL DEFAULT now()
);
-- In-game event calendar (needs a Mighty key). The API only lists current and upcoming events, so rows
-- are kept after they end to show recent history.
CREATE TABLE IF NOT EXISTS roster.calendar (
  kid integer NOT NULL,
  name text NOT NULL,
  begin_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,        -- exclusive (midnight UTC after the last day)
  category text,
  when_text text,                     -- the game's own label, e.g. "7 Dec 00:00 – 8 Dec 24:00" (UTC)
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kid, name, begin_at)
);
-- Other alliances can be in another kingdom (a KvK opponent's top alliances). NULL means ours
-- (rows from before the column existed; lib/migrate.ts fills them in).
ALTER TABLE roster.watch_snapshots ADD COLUMN IF NOT EXISTS kid integer;
CREATE INDEX IF NOT EXISTS watch_snapshots_kid ON roster.watch_snapshots (kid, taken_at);
-- Full profiles of other alliances' members (kind = 'full' watch snapshots), same layout as member_profiles.
CREATE TABLE IF NOT EXISTS roster.watch_profiles (
  snapshot_id bigint NOT NULL REFERENCES roster.watch_snapshots(id) ON DELETE CASCADE,
  uid bigint NOT NULL,
  vip integer,
  x integer,
  y integer,
  heroes_hash text REFERENCES roster.profile_blobs(hash),
  gov_gear_hash text REFERENCES roster.profile_blobs(hash),
  troops_hash text,
  gov_gear_hidden boolean,
  board_types smallint[],
  board_ranks integer[],
  board_values bigint[],
  board_labels text[],
  shield_until timestamptz,
  burn_until timestamptz,
  PRIMARY KEY (snapshot_id, uid)
);
CREATE INDEX IF NOT EXISTS watch_profiles_uid ON roster.watch_profiles (uid);
CREATE INDEX IF NOT EXISTS member_profiles_uid ON roster.member_profiles (uid);
-- Every full profile, ours and other alliances', with when and where it was taken.
CREATE OR REPLACE VIEW roster.all_profiles AS
  SELECT p.snapshot_id, p.uid, p.vip, p.x, p.y, p.heroes_hash, p.gov_gear_hash, p.troops_hash, p.gov_gear_hidden,
    p.shield_until, p.burn_until, p.troops, p.ranks, p.board_types, p.board_ranks, p.board_values, p.board_labels,
    s.taken_at, s.tag, s.kid, s.aid, s.abbr
  FROM roster.member_profiles p JOIN roster.snapshots s ON s.id = p.snapshot_id
  UNION ALL
  SELECT p.snapshot_id, p.uid, p.vip, p.x, p.y, p.heroes_hash, p.gov_gear_hash, p.troops_hash, p.gov_gear_hidden,
    p.shield_until, p.burn_until, NULL::jsonb, NULL::jsonb, p.board_types, p.board_ranks, p.board_values, p.board_labels,
    s.taken_at, NULL::text, s.kid, s.aid, s.abbr
  FROM roster.watch_profiles p JOIN roster.watch_snapshots s ON s.id = p.snapshot_id;
-- What a member's power is made of, one reading per tracking day (scripts/power.ts, lib/powerParts.ts).
-- NULL = the player has none of that part. ranks: kingdom rank per part, in the columns' order.
CREATE TABLE IF NOT EXISTS roster.power_parts (
  uid bigint NOT NULL,
  day date NOT NULL,                  -- tracking day the API measured it on
  at timestamptz NOT NULL,
  troops bigint, buildings bigint, research bigint, heroes bigint, hero_gear bigint,
  gov_gear bigint, charms bigint, pets bigint, masters bigint,
  ranks integer[],
  PRIMARY KEY (uid, day)
);
-- Neighbouring kingdoms (likely KvK opponents): daily kingdom stats and the top of two leaderboards.
CREATE TABLE IF NOT EXISTS roster.kingdom_days (
  kid integer NOT NULL,
  day date NOT NULL,                  -- tracking day (lib/days.ts)
  taken_at timestamptz NOT NULL,
  opened_on date,
  player_count integer,
  active_7d integer,
  alliance_count integer,
  power bigint,
  power_rank integer,
  power_gain_7d bigint,
  tc_pushers_7d integer,
  data jsonb,                         -- the whole kingdom response, for fields not broken out above
  PRIMARY KEY (kid, day)
);
CREATE TABLE IF NOT EXISTS roster.kingdom_board_rows (
  kid integer NOT NULL,
  day date NOT NULL,
  board text NOT NULL,                -- 'alliance_power' | 'personal_power'
  rank integer NOT NULL,
  entity bigint,                      -- aid or uid
  abbr text,
  name text,
  score bigint,
  PRIMARY KEY (kid, day, board, rank)
);
-- Our kingdom's top-100 leaderboards, one row per board per tracking day as parallel arrays (about
-- 40 KB a day for all 26). entities: uids, or alliance ids on the two alliance boards. Rows before
-- 2026-12-22 were rebuilt from member profiles, so a few places are missing.
CREATE TABLE IF NOT EXISTS roster.leaderboards (
  board text NOT NULL,                -- lib/boards.ts
  day date NOT NULL,
  taken_at timestamptz NOT NULL,
  ranks integer[] NOT NULL,
  entities bigint[] NOT NULL,
  scores bigint[] NOT NULL,
  PRIMARY KEY (board, day)
);
-- The same boards of neighbouring kingdoms, summarized.
CREATE TABLE IF NOT EXISTS roster.kingdom_tops (
  kid integer NOT NULL,
  day date NOT NULL,
  board text NOT NULL,
  n integer NOT NULL,                 -- how many are on it (up to 100)
  top1 bigint, top10 bigint, total bigint,
  PRIMARY KEY (kid, day, board)
);
-- Every kingdom in the game (scripts/kingdoms.ts): near ours daily, the rest weekly. From top_players
-- on, each column is the combined score of the kingdom's top 100 on that board.
CREATE TABLE IF NOT EXISTS roster.kingdom_stats (
  kid integer NOT NULL,
  day date NOT NULL,
  taken_at timestamptz NOT NULL,
  opened_on date NOT NULL,
  located bigint, player_count bigint, active_7d bigint, active_30d bigint, alliance_count bigint,
  power bigint, power_rank bigint, power_gain_7d bigint, tc_pushers_7d bigint,
  top_players bigint, top_alliances bigint, kills bigint, alliance_kills bigint, heroes bigint, troops bigint,
  buildings bigint, research bigint, hero_gear bigint, gov_gear bigint, charms bigint, pets bigint,
  masters bigint, mystic_trial bigint,
  PRIMARY KEY (kid, day)
);
-- KvK prep scores of every pair (kid is the lower number of the two).
CREATE TABLE IF NOT EXISTS roster.kvk_results (
  season integer NOT NULL,
  kid integer NOT NULL,
  opponent integer NOT NULL,
  score bigint,
  opponent_score bigint,
  days jsonb,                         -- [[day, score, opponent score], …]
  final boolean NOT NULL DEFAULT false,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (season, kid)
);
-- Every KvK pair of a season (GET /v1/kvk/matchups), one row per kingdom: shows which neighbours are
-- already in KvK and who they drew.
CREATE TABLE IF NOT EXISTS roster.kvk_pairs (
  season integer NOT NULL,
  kid integer NOT NULL,
  opponent integer,                   -- NULL for a bye
  stage text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (season, kid)
);
`;

export type SnapshotRow = {
  id: number;
  taken_at: string;
  kid: number;
  tag: string;
  kind: "full" | "roster";
  abbr: string | null;
  aid: number | null;
  alliance_name: string | null;
  alliance_power: number | null;
  member_count: number | null;
  power_rank: number | null;
  leader_name: string | null;
  members_fresh: number | null;
  members_pending: number | null;
};

export type MemberRow = {
  snapshot_id: number;
  uid: number;
  governor_id: number | null;
  nick_name: string | null;
  power: number | null;
  town_center_level: number | null;
  kills: number | null;
  alliance_rank: number | null;
  alliance_rank_label: string | null;
  avatar_url: string | null;
};

export type WatchSnapshotRow = {
  id: number; taken_at: string; aid: number; abbr: string | null; name: string | null; power: number | null;
  member_count: number | null; power_rank: number | null; leader_name: string | null;
  kind: "hourly" | "daily" | "full";
  kid: number | null;
};

export type OutsideRow = {
  taken_at: string;
  uid: number;
  governor_id: number | null;
  nick_name: string | null;
  power: number | null;
  town_center_level: number | null;
  kills: number | null;
  avatar_url: string | null;
  kid: number | null;
  aid: number | null;
  alliance_abbr: string | null;
  alliance_name: string | null;
  alliance_rank: number | null;
};

export type ProfileRow = {
  snapshot_id: number;
  uid: number;
  vip: number | null;
  x: number | null;
  y: number | null;
  heroes_hash: string | null;
  gov_gear_hash: string | null;
  troops_hash: string | null;
  gov_gear_hidden: boolean | null;
  shield_until: string | null;
  burn_until: string | null;
  troops: import("./profile.ts").Troops | null; // old format, before troops_hash
  ranks: import("./profile.ts").Ranks | null; // old format, before the board_* arrays
  board_types: number[] | null;
  board_ranks: (number | null)[] | null;
  board_values: (number | string | null)[] | null; // bigint[] arrives as strings
  board_labels: (string | null)[] | null;
};

export type BoardRow = {
  snapshot_id: number;
  rank: number | null;
  aid: number;
  abbr: string | null;
  name: string | null;
  score: number | null;
};

// One pool per process; kept on globalThis so dev-mode reloads don't open new pools.
const g = globalThis as typeof globalThis & { __rosterPool?: pg.Pool; __rosterReady?: Promise<void>; __rosterSchema?: string };

export function getPool(): pg.Pool {
  if (!g.__rosterPool) {
    g.__rosterPool = new pg.Pool({ connectionString: DATABASE_URL, max: 5, connectionTimeoutMillis: 5000 });
    // An idle connection the server drops (restart, network blip) emits 'error' on the pool; unhandled,
    // that crashes the process. The pool discards the connection and opens a new one when next needed.
    g.__rosterPool.on("error", (err) => console.warn(`database connection dropped: ${err.message}`));
  }
  return g.__rosterPool;
}

/** Pool with the schema created (once per process, and again in dev when SCHEMA itself changes). */
export async function db(): Promise<pg.Pool> {
  const pool = getPool();
  if (g.__rosterSchema !== SCHEMA) { g.__rosterSchema = SCHEMA; g.__rosterReady = undefined; }
  // Then the one-time data migrations (lib/migrate.ts; each runs once, under a lock).
  g.__rosterReady ??= pool.query(SCHEMA).then(() => import("./migrate.ts")).then((m) => m.migrate(pool)).then(() => undefined, (err) => {
    g.__rosterReady = undefined; // retry next time, e.g. if Postgres wasn't up yet
    throw err;
  });
  await g.__rosterReady;
  return pool;
}

export async function closeDb(): Promise<void> {
  await g.__rosterPool?.end();
  g.__rosterPool = undefined;
  g.__rosterReady = undefined;
}
