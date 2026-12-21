// Outpost control over time, from roster.outpost_changes (written by the hourly refresh, lib/outposts.ts):
// who holds how many outposts now and a week ago, and every capture and attack seen.
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { db } from "./db.ts";
import { tagOfAid } from "./config.ts";

const DAY = 86_400_000;

export type Holding = {
  aid: number | null; abbr: string; tag: string | null;
  held: number; heldWeekAgo: number | null; // null: no history that far back yet
  gained: number; lost: number;             // captures in the last 7 days
  vulnerable: number; levels: number[];     // outposts held per level (index = level)
};
export type OutpostEvent = {
  at: string; prevAt: string; outpostId: number; name: string; level: number | null;
  kind: "captured" | "attacked" | "lost";   // lost: back to no owner
  from: { aid: number | null; abbr: string | null; tag: string | null };
  to: { aid: number | null; abbr: string | null; tag: string | null };
};
export type OutpostActivity = {
  since: string | null;                     // first read with history (null until the second hourly read)
  holdings: Holding[]; events: OutpostEvent[];
  ownerSince: Record<number, string>;       // outpost id → when its current owner took it (if seen)
};

type Row = { outpost_id: number; name: string | null; level: number | null; state: string | null; owner_aid: string | null; owner_abbr: string | null };
// Timestamps come back as strings (lib/db.ts).
type Change = { outpost_id: number; at: string; prev_at: string; from_aid: string | null; from_abbr: string | null;
  to_aid: string | null; to_abbr: string | null; from_state: string | null; to_state: string | null };

const side = (aid: string | null, abbr: string | null) => {
  const id = aid == null ? null : Number(aid);
  return { aid: id, abbr, tag: id ? tagOfAid(id) ?? null : null };
};

export async function getOutpostActivity(days = 14): Promise<OutpostActivity> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const pool = await db();
  const [{ rows: now }, { rows: changes }, { rows: [first] }, { rows: takes }] = await Promise.all([
    pool.query<Row>("SELECT outpost_id, name, level, state, owner_aid, owner_abbr FROM roster.outposts"),
    pool.query<Change>(
      `SELECT outpost_id, at, prev_at, from_aid, from_abbr, to_aid, to_abbr, from_state, to_state FROM roster.outpost_changes
       WHERE at > now() - make_interval(days => $1) ORDER BY at`, [Math.max(days, 7)]),
    pool.query<{ since: string | null }>("SELECT min(prev_at) AS since FROM roster.outpost_changes"),
    pool.query<{ outpost_id: number; at: string }>(
      `SELECT DISTINCT ON (outpost_id) outpost_id, at FROM roster.outpost_changes
       WHERE from_aid IS DISTINCT FROM to_aid ORDER BY outpost_id, at DESC`),
  ]);
  const since = first?.since ? new Date(first.since).toISOString() : null;
  const info = new Map(now.map((o) => [o.outpost_id, o]));
  const owned = (c: Change) => c.from_aid !== c.to_aid;
  const weekAgo = Date.now() - 7 * DAY;

  // Holdings now and a week ago: an outpost's owner a week ago is the "from" of its first owner change since.
  const key = (aid: string | null) => aid ?? "none";
  const hold = new Map<string, Holding>();
  const get = (aid: string | null, abbr: string | null) => {
    const k = key(aid);
    if (!hold.has(k)) hold.set(k, { ...side(aid, abbr), abbr: abbr ?? (aid ? aid : "Unowned"), held: 0, heldWeekAgo: 0, gained: 0, lost: 0, vulnerable: 0, levels: [] });
    return hold.get(k)!;
  };
  const known = since != null && Date.parse(since) <= weekAgo;
  for (const o of now) {
    const h = get(o.owner_aid, o.owner_abbr);
    h.held++;
    if (o.state === "vulnerable" || o.state === "capturing") h.vulnerable++;
    if (o.level != null) h.levels[o.level] = (h.levels[o.level] ?? 0) + 1;
    const firstChange = changes.find((c) => c.outpost_id === o.outpost_id && owned(c) && Date.parse(c.at) > weekAgo);
    const then = firstChange ? get(firstChange.from_aid, firstChange.from_abbr) : h;
    then.heldWeekAgo = (then.heldWeekAgo ?? 0) + 1;
  }
  for (const c of changes) {
    if (!owned(c) || Date.parse(c.at) <= weekAgo) continue;
    get(c.to_aid, c.to_abbr).gained++;
    get(c.from_aid, c.from_abbr).lost++;
  }
  const holdings = [...hold.values()]
    .map((h) => ({ ...h, heldWeekAgo: known ? h.heldWeekAgo : null }))
    .filter((h) => h.held || h.gained || h.lost || h.heldWeekAgo)
    .sort((a, b) => Number(a.aid == null) - Number(b.aid == null) || b.held - a.held || b.gained - a.gained);

  const cutoff = Date.now() - days * DAY;
  const events: OutpostEvent[] = changes
    .filter((c) => Date.parse(c.at) > cutoff && (owned(c) || c.to_state === "capturing"))
    .map((c) => {
      const o = info.get(c.outpost_id);
      return {
        at: new Date(c.at).toISOString(), prevAt: new Date(c.prev_at).toISOString(), outpostId: c.outpost_id,
        name: o?.name ?? `Outpost ${c.outpost_id}`, level: o?.level ?? null,
        kind: !owned(c) ? "attacked" as const : c.to_aid == null ? "lost" as const : "captured" as const,
        from: side(c.from_aid, c.from_abbr), to: side(c.to_aid, c.to_abbr),
      };
    })
    .reverse();

  const ownerSince = Object.fromEntries(takes.map((t) => [t.outpost_id, new Date(t.at).toISOString()]));
  return { since, holdings, events, ownerSince };
}
