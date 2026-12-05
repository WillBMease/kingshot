// Store the kingdom's event leaderboards (Officer Project, Armament Competition, All Out, Strongest
// Governor). Free for every key. MightPulse captures each board once near the end of the event, so
// an event is fetched once and only re-fetched if its capture changes.
//   npm run events            fetch new events
//   npm run events -- --all   re-fetch every listed event
// Cost: 1 request for the list + 1 per new event.
import type pg from "pg";
import { closeDb, db } from "../lib/db.ts";
import { KID } from "../lib/config.ts";
import { writeLastRun } from "../lib/lastRun.ts";
import { apiGet } from "../lib/mightpulse.ts";

const all = process.argv.includes("--all");

type Snap = { captured_at?: string | null; minutes_before_end?: number | null; is_final_result?: boolean | null };
type EventMeta = {
  event_id: string; slug: string; name?: string; title?: string; date_key: string;
  begin_ts?: number; end_ts?: number; status?: string; note?: string | null; snapshot?: Snap | null;
};
type EventRow = {
  rank: number; score?: number | null; governor_id?: number | null; uid?: number | null;
  kingdom_at_event?: number | null; kingdom?: number | null;
  current?: { nick_name?: string | null; kingdom?: number | null; aid?: number | null; alliance_abbr?: string | null } | null;
  nick_name?: string | null;
};
type EventBoard = {
  key: string; name?: string; type?: string; scope?: string; stage?: number | null; top_n?: number;
  count?: number; all_ranked_listed?: boolean; rank_cutoff_score?: number | null; rows?: EventRow[];
};
type EventDetail = EventMeta & { boards?: EventBoard[] };

const ts = (s?: number) => (s ? new Date(s * 1000).toISOString() : null);

async function store(pool: pg.Pool, e: EventDetail): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM roster.events WHERE event_id = $1", [e.event_id]); // cascades to boards and rows
    await client.query(
      `INSERT INTO roster.events (event_id, kid, slug, name, title, begin_at, end_at, status, captured_at,
         minutes_before_end, is_final, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [e.event_id, KID, e.slug, e.name ?? null, e.title ?? null, ts(e.begin_ts), ts(e.end_ts), e.status ?? null,
        e.snapshot?.captured_at ?? null, e.snapshot?.minutes_before_end ?? null, e.snapshot?.is_final_result ?? null, e.note ?? null]);
    let n = 0;
    for (const b of e.boards ?? []) {
      await client.query(
        `INSERT INTO roster.event_boards (event_id, board, name, type, scope, stage, top_n, row_count, all_listed, cutoff)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [e.event_id, b.key, b.name ?? null, b.type ?? null, b.scope ?? null, b.stage ?? null, b.top_n ?? null,
          b.count ?? b.rows?.length ?? 0, b.all_ranked_listed ?? null, b.rank_cutoff_score ?? null]);
      const rows = (b.rows ?? []).filter((r) => r.rank != null);
      if (!rows.length) continue;
      await client.query(
        `INSERT INTO roster.event_rows (event_id, board, rank, score, uid, governor_id, nick_name, kingdom_at_event,
           kingdom, cur_aid, cur_abbr)
         SELECT $1, $2, * FROM unnest($3::int[], $4::bigint[], $5::bigint[], $6::bigint[], $7::text[], $8::int[],
           $9::int[], $10::bigint[], $11::text[])
         ON CONFLICT DO NOTHING`,
        [e.event_id, b.key, rows.map((r) => r.rank), rows.map((r) => r.score ?? null), rows.map((r) => r.uid ?? null),
          rows.map((r) => r.governor_id ?? null), rows.map((r) => r.current?.nick_name ?? r.nick_name ?? null),
          rows.map((r) => r.kingdom_at_event ?? null), rows.map((r) => r.kingdom ?? null),
          rows.map((r) => r.current?.aid ?? null), rows.map((r) => r.current?.alliance_abbr ?? null)]);
      n += rows.length;
    }
    await client.query("COMMIT");
    return n;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function run(): Promise<{ ok: boolean; message: string }> {
  const pool = await db();
  const { data: list } = await apiGet<{ events?: EventMeta[] }>(`/kingdoms/${KID}/event-scores`);
  const events = list.events ?? [];
  const { rows: have } = await pool.query<{ event_id: string; captured_at: string | null }>(
    "SELECT event_id, captured_at FROM roster.events WHERE kid = $1", [KID]);
  const known = new Map(have.map((h) => [h.event_id, h.captured_at]));
  const sameCapture = (e: EventMeta) => {
    const a = known.get(e.event_id), b = e.snapshot?.captured_at;
    return a != null && b != null && new Date(a).getTime() === new Date(b).getTime();
  };
  const todo = events.filter((e) => all || !known.has(e.event_id) || !sameCapture(e));
  const done: string[] = [];
  for (const e of todo) {
    const { data } = await apiGet<EventDetail>(`/kingdoms/${KID}/event-scores/${e.slug}/${e.date_key}?board=all`);
    const n = await store(pool, data);
    done.push(`${data.title ?? e.event_id} (${n} rows)`);
  }
  return {
    ok: true,
    message: done.length ? `stored ${done.join(", ")}` : `no new events (${events.length} listed, all stored)`,
  };
}

try {
  const { message } = await run();
  console.log(message);
  await writeLastRun("events", { ok: true, message });
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Events failed: ${message}`);
  await writeLastRun("events", { ok: false, message }).catch(() => {});
  process.exitCode = 1;
} finally {
  await closeDb();
}
