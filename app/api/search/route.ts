// Type-ahead search for the ⌘K menu: a few players plus any alliance whose tag or name matches.
import { connection, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { searchPlayers } from "@/lib/search";
import { NO_ALLIANCE, tagOfAid } from "@/lib/config";
import { fmt } from "@/lib/format";

export type QuickPlayer = { uid: number; name: string; avatar: string | null; power: string; where: string; tracked: boolean; was: string | null };
export type QuickAlliance = { aid: number; abbr: string; name: string | null; power: string; rank: number | null; href: string; tracked: boolean };
export type QuickResults = { players: QuickPlayer[]; alliances: QuickAlliance[] };

export async function GET(req: NextRequest) {
  await connection();
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2) return Response.json({ players: [], alliances: [] } satisfies QuickResults);
  const [hits, alliances] = await Promise.all([searchPlayers(q, 8), searchAlliances(q)]);
  const players = hits.map((h): QuickPlayer => ({
    uid: h.uid, name: h.name, avatar: h.avatar, power: fmt(h.power),
    where: (h.where === NO_ALLIANCE ? "No alliance" : `[${h.where}]`) + (h.kingdom ? ` · #${h.kingdom}` : ""), tracked: h.tracked, was: h.matchedName,
  }));
  return Response.json({ players, alliances } satisfies QuickResults);
}

async function searchAlliances(q: string): Promise<QuickAlliance[]> {
  const pool = await db();
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  // Latest sighting of every alliance we've watched, matched on its current tag or name.
  const { rows } = await pool.query<{ aid: number; abbr: string | null; name: string | null; power: number | null; power_rank: number | null }>(
    `SELECT * FROM (
       SELECT DISTINCT ON (aid) aid, abbr, name, power, power_rank FROM roster.watch_snapshots ORDER BY aid, taken_at DESC
     ) a WHERE abbr ILIKE $1 OR name ILIKE $1
     ORDER BY lower(abbr) = lower($2) DESC, power DESC NULLS LAST LIMIT 6`, [like, q]);
  return rows.map((r) => {
    const tag = tagOfAid(r.aid);
    return {
      aid: r.aid, abbr: tag ?? r.abbr ?? String(r.aid), name: r.name, power: fmt(r.power), rank: r.power_rank,
      href: tag ? `/${tag}` : `/kingdom/${r.aid}`, tracked: !!tag,
    };
  });
}
