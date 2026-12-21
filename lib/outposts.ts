// The kingdom's outposts (owner, level, buff, protection timer), fetched hourly with the refresh. Each
// owner or state change since the previous read goes into roster.outpost_changes.
// One API request per run; any key can read them.
import type pg from "pg";
import { KID } from "./config.ts";
import { int, isoTime } from "./collect.ts";
import { apiGet } from "./mightpulse.ts";

type ApiOutpost = {
  outpost_id: number; name?: string; level?: number; x?: number; y?: number;
  buff?: { name?: string; pct?: number } | null; state?: string;
  owner?: { aid?: number; abbr?: string; name?: string } | null;
  end_time?: number | null; updated_at?: number | null;
};

export async function refreshOutposts(pool: pg.Pool | null): Promise<string> {
  const { data } = await apiGet<{ outposts?: ApiOutpost[] }>(`/kingdoms/${KID}/outposts`);
  const list = (data.outposts ?? []).filter((o) => int(o.outpost_id) != null);
  if (!list.length) throw new Error("no outposts in the API response");
  if (!pool) return `outposts: ${list.length}`;
  const now = new Date().toISOString();
  // One statement: the change log reads the rows as they were before the upsert replaces them.
  const { rows: [{ changes }] } = await pool.query<{ changes: number }>(
    `WITH incoming AS (
       SELECT * FROM unnest($1::int[], $2::text[], $3::int[], $4::int[], $5::int[], $6::text[], $7::real[],
         $8::text[], $9::bigint[], $10::text[], $11::text[], $12::timestamptz[], $14::timestamptz[])
         AS t(outpost_id, name, level, x, y, buff_name, buff_pct, state, owner_aid, owner_abbr, owner_name, end_time, updated_at)),
     logged AS (
       INSERT INTO roster.outpost_changes (outpost_id, at, prev_at, from_aid, from_abbr, to_aid, to_abbr, from_state, to_state)
       SELECT i.outpost_id, $13::timestamptz, o.fetched_at, o.owner_aid, o.owner_abbr, i.owner_aid, i.owner_abbr, o.state, i.state
       FROM incoming i JOIN roster.outposts o USING (outpost_id)
       WHERE o.owner_aid IS DISTINCT FROM i.owner_aid OR o.state IS DISTINCT FROM i.state
       RETURNING 1),
     saved AS (
       INSERT INTO roster.outposts (outpost_id, name, level, x, y, buff_name, buff_pct, state, owner_aid, owner_abbr, owner_name,
         end_time, updated_at, fetched_at)
       SELECT *, $13::timestamptz FROM incoming
       ON CONFLICT (outpost_id) DO UPDATE SET name = EXCLUDED.name, level = EXCLUDED.level, x = EXCLUDED.x, y = EXCLUDED.y,
         buff_name = EXCLUDED.buff_name, buff_pct = EXCLUDED.buff_pct, state = EXCLUDED.state, owner_aid = EXCLUDED.owner_aid,
         owner_abbr = EXCLUDED.owner_abbr, owner_name = EXCLUDED.owner_name, end_time = EXCLUDED.end_time,
         updated_at = EXCLUDED.updated_at, fetched_at = EXCLUDED.fetched_at
       RETURNING 1)
     SELECT (SELECT count(*) FROM logged)::int AS changes, (SELECT count(*) FROM saved)::int AS saved`,
    [list.map((o) => o.outpost_id), list.map((o) => o.name ?? null), list.map((o) => int(o.level)), list.map((o) => int(o.x)),
      list.map((o) => int(o.y)), list.map((o) => o.buff?.name ?? null), list.map((o) => o.buff?.pct ?? null),
      list.map((o) => o.state ?? null), list.map((o) => int(o.owner?.aid)), list.map((o) => o.owner?.abbr ?? null),
      list.map((o) => o.owner?.name ?? null), list.map((o) => isoTime(o.end_time)), now, list.map((o) => isoTime(o.updated_at))]);
  return `outposts: ${list.length}${changes ? ` (${changes} changed)` : ""}`;
}
