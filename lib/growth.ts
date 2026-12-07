// A player's growth and activity at a glance, for sizing up members and recruits alike: power gained
// over 7 and 30 days, the average pace, how often their power went up, Town Center upgrades, alliance
// switches and city moves. Built from the daily history and timeline the player page already loads.
import { db } from "./db.ts";
import type { MemberHistory } from "./stats.ts";
import type { TimelineEvent } from "./timeline.ts";

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);

export type Growth = {
  span: number;                 // days between the first and last power reading
  gain7: number | null; gain30: number | null; total: number | null; // total: first to last reading
  perDay: number | null;        // average power gained a day over the whole span
  pctPerWeek: number | null;    // the same pace as compound growth per week
  upDays: number; steps: number; // readings where power went up, of readings that follow another
  tcUps: number; alliances: number; switches: number; cityMoves: number; renames: number;
};

export function growthOf(m: MemberHistory, events: TimelineEvent[]): Growth {
  const pts = m.history.filter((h): h is typeof h & { power: number } => h.power != null);
  const first = pts[0], last = pts.at(-1);
  const span = first && last ? Math.round((ms(last.date) - ms(first.date)) / DAY) : 0;
  const gainOver = (days: number) => {
    if (!last) return null;
    const base = [...pts].reverse().find((p) => ms(p.date) <= ms(last.date) - days * DAY);
    return base ? last.power - base.power : null;
  };
  let upDays = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i].power > pts[i - 1].power) upDays++;
  const count = (k: TimelineEvent["kind"]) => events.filter((e) => e.kind === k).length;
  const places = new Set(m.history.map((h) => h.tag ?? h.outside).filter((w): w is string => !!w));
  return {
    span,
    gain7: gainOver(7), gain30: gainOver(30), total: first && last ? last.power - first.power : null,
    perDay: span > 0 ? (last!.power - first!.power) / span : null,
    pctPerWeek: span >= 7 && first!.power > 0 ? ((last!.power / first!.power) ** (7 / span) - 1) * 100 : null,
    upDays, steps: Math.max(0, pts.length - 1),
    tcUps: count("tc"), alliances: places.size, switches: count("moved") + count("joined") + count("left"),
    cityMoves: count("city"), renames: count("name"),
  };
}

/** Where a player's power ranks among every city on the map (seen in the last 3 days). */
export async function kingdomRank(uid: number): Promise<{ rank: number; of: number } | null> {
  const { rows: [r] } = await (await db()).query<{ rank: number | null; of: number }>(
    `WITH recent AS (SELECT uid, power FROM roster.cities WHERE seen_at >= now() - interval '3 days' AND power IS NOT NULL)
     SELECT (SELECT count(*) + 1 FROM recent WHERE power > me.power) AS rank, (SELECT count(*) FROM recent) AS of
     FROM recent me WHERE me.uid = $1`, [uid]);
  return r?.rank != null ? { rank: Number(r.rank), of: Number(r.of) } : null;
}
