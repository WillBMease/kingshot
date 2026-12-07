// The kingdom's outposts (owner, level, buff, protection timer), fetched hourly with the refresh.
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
  await pool.query(
    `INSERT INTO roster.outposts (outpost_id, name, level, x, y, buff_name, buff_pct, state, owner_aid, owner_abbr, owner_name,
       end_time, updated_at, fetched_at)
     SELECT *, $13::timestamptz FROM unnest($1::int[], $2::text[], $3::int[], $4::int[], $5::int[], $6::text[], $7::real[],
       $8::text[], $9::bigint[], $10::text[], $11::text[], $12::timestamptz[], $14::timestamptz[])
     ON CONFLICT (outpost_id) DO UPDATE SET name = EXCLUDED.name, level = EXCLUDED.level, x = EXCLUDED.x, y = EXCLUDED.y,
       buff_name = EXCLUDED.buff_name, buff_pct = EXCLUDED.buff_pct, state = EXCLUDED.state, owner_aid = EXCLUDED.owner_aid,
       owner_abbr = EXCLUDED.owner_abbr, owner_name = EXCLUDED.owner_name, end_time = EXCLUDED.end_time,
       updated_at = EXCLUDED.updated_at, fetched_at = EXCLUDED.fetched_at`,
    [list.map((o) => o.outpost_id), list.map((o) => o.name ?? null), list.map((o) => int(o.level)), list.map((o) => int(o.x)),
      list.map((o) => int(o.y)), list.map((o) => o.buff?.name ?? null), list.map((o) => o.buff?.pct ?? null),
      list.map((o) => o.state ?? null), list.map((o) => int(o.owner?.aid)), list.map((o) => o.owner?.abbr ?? null),
      list.map((o) => o.owner?.name ?? null), list.map((o) => isoTime(o.end_time)), now, list.map((o) => isoTime(o.updated_at))]);
  return `outposts: ${list.length}`;
}
