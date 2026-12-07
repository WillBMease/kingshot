// Avatars live once per player in roster.avatars (the latest one we've seen) instead of on every
// roster row: an avatar URL is about a third of each hourly roster row and almost never changes.
// Writers call saveAvatars; readers overlay the latest avatar with withAvatars (or join the table).
import type pg from "pg";
import { db } from "./db.ts";

type Queryable = Pick<pg.Pool | pg.PoolClient, "query">;

/** Store each player's latest avatar (only when it changed). */
export async function saveAvatars(q: Queryable, items: { uid: number | null | undefined; avatar_url?: string | null }[]): Promise<void> {
  const latest = new Map<number, string>();
  for (const i of items) if (i.uid != null && i.avatar_url) latest.set(Number(i.uid), i.avatar_url);
  if (!latest.size) return;
  await q.query(
    `INSERT INTO roster.avatars (uid, avatar_url) SELECT * FROM unnest($1::bigint[], $2::text[])
     ON CONFLICT (uid) DO UPDATE SET avatar_url = EXCLUDED.avatar_url, updated_at = now()
     WHERE roster.avatars.avatar_url IS DISTINCT FROM EXCLUDED.avatar_url`,
    [[...latest.keys()], [...latest.values()]]);
}

/** Each player's latest avatar URL. */
export async function avatarsOf(uids: number[]): Promise<Map<number, string>> {
  const want = [...new Set(uids)];
  if (!want.length) return new Map();
  const { rows } = await (await db()).query<{ uid: number; avatar_url: string }>(
    "SELECT uid, avatar_url FROM roster.avatars WHERE uid = ANY($1::bigint[])", [want]);
  return new Map(rows.map((r) => [r.uid, r.avatar_url]));
}

/** Rows with the latest avatar filled in (older rows may still carry their own; the latest wins). */
export async function withAvatars<T extends { uid: number; avatar_url: string | null }>(rows: T[]): Promise<T[]> {
  if (!rows.length) return rows;
  const av = await avatarsOf(rows.map((r) => r.uid));
  for (const r of rows) r.avatar_url = av.get(r.uid) ?? r.avatar_url;
  return rows;
}
