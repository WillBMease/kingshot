// Every player we know on both sides of the KvK matchup: strength, Town Center level, recent fighting and
// whether they've gone quiet. The matchup, target finder and officers' planning help are all built on it.
import { cacheLife } from "next/cache";
import { ALLIANCES, HOME, KID, TRACKED_AIDS } from "./config.ts";
import { db } from "./db.ts";
import { fightScorer } from "./fightScore.ts";
import { LONG } from "./kingdomAge.ts";
import { getOpponentAlliances } from "./neighbors.ts";
import { getReadiness, type ReadinessRow } from "./readiness.ts";

export type KvkFighter = {
  uid: number; name: string; avatar: string | null;
  aid: number; abbr: string; ours: boolean;
  power: number; score: number;     // lib/fightScore.ts
  tc: number | null;                // Town Center level (31+ = Truegold levels)
  kills: number | null;
  killsWeek: number | null;         // kills gained over about a week
  gain7: number | null;             // power gained over about a week
  quiet: boolean | null;            // no change in power or kills for three days
  troop: string; troopScore: number; excl: number | null;
  heroes: { name: string; excl: number | null }[]; // the strongest players on each side only
  killsRank: number | null;
};
export type KvkSide = { aid: number; tag: string | null; abbr: string; name: string | null; power: number | null; ours: boolean };
export type Fighters = { sides: KvkSide[]; list: KvkFighter[] };

const WITH_HEROES = 100;
/** Long decimals would only make the cached copy bigger (it's about 1 MB, and entries over 2 MB aren't kept). */
const hundredths = (n: number) => Math.round(n * 100) / 100;

/** Each player's newest power, kills and Town Center level, with how they've moved over three days and a week. */
async function movement(aids: number[]) {
  const { rows } = await (await db()).query<{ uid: string; power: string | null; kills: string | null; tc: number | null; power3: string | null; kills3: string | null; power7: string | null; kills7: string | null }>(
    `WITH snaps AS (
       SELECT 'w' AS src, id, aid, taken_at FROM roster.watch_snapshots WHERE aid = ANY($1::bigint[]) AND taken_at > now() - interval '9 days'
       UNION ALL
       SELECT 's', id, aid, taken_at FROM roster.snapshots WHERE aid = ANY($1::bigint[]) AND taken_at > now() - interval '9 days'),
     picked AS (
       (SELECT DISTINCT ON (aid) 'now' AS slot, src, id FROM snaps ORDER BY aid, taken_at DESC)
       UNION ALL
       (SELECT DISTINCT ON (aid) 'd3', src, id FROM snaps WHERE taken_at <= now() - interval '3 days' ORDER BY aid, taken_at DESC)
       UNION ALL
       (SELECT DISTINCT ON (aid) 'd7', src, id FROM snaps WHERE taken_at <= now() - interval '6 days 12 hours' ORDER BY aid, taken_at DESC)),
     seen AS (
       SELECT p.slot, m.uid, m.power, m.kills, m.town_center_level AS tc FROM picked p JOIN roster.watch_members m ON p.src = 'w' AND m.snapshot_id = p.id
       UNION ALL
       SELECT p.slot, m.uid, m.power, m.kills, m.town_center_level FROM picked p JOIN roster.member_snapshots m ON p.src = 's' AND m.snapshot_id = p.id)
     SELECT uid, max(tc) FILTER (WHERE slot = 'now') AS tc,
       max(power) FILTER (WHERE slot = 'now') AS power, max(kills) FILTER (WHERE slot = 'now') AS kills,
       max(power) FILTER (WHERE slot = 'd3') AS power3, max(kills) FILTER (WHERE slot = 'd3') AS kills3,
       max(power) FILTER (WHERE slot = 'd7') AS power7, max(kills) FILTER (WHERE slot = 'd7') AS kills7
     FROM seen GROUP BY uid`, [aids]);
  const n = (v: string | null) => (v == null ? null : Number(v));
  return new Map(rows.map((r) => [Number(r.uid), { tc: r.tc, power: n(r.power), kills: n(r.kills), power3: n(r.power3), kills3: n(r.kills3), power7: n(r.power7), kills7: n(r.kills7) }]));
}

/** Null until the opponent's rosters have been collected. */
export async function getFighters(opponent: number): Promise<Fighters | null> {
  "use cache: remote";
  cacheLife(LONG); // full rosters are taken once a day, and reading ~30 of them is heavy
  const [theirs, others] = await Promise.all([getOpponentAlliances(opponent), getOpponentAlliances(KID)]);
  if (!theirs.length) return null;
  const sides: KvkSide[] = [
    ...ALLIANCES.map((a) => ({ aid: a.aid, tag: a.tag as string | null, abbr: a.tag as string, name: null, power: null, ours: true })),
    ...others.filter((a) => !TRACKED_AIDS.has(a.aid)).map((a) => ({ aid: a.aid, tag: null, abbr: a.abbr ?? "?", name: a.name, power: a.power, ours: true })),
    ...theirs.map((a) => ({ aid: a.aid, tag: null, abbr: a.abbr ?? "?", name: a.name, power: a.power, ours: false })),
  ];
  // A few at a time: the database pool is small.
  const rosters: ReadinessRow[][] = [];
  for (let i = 0; i < sides.length; i += 4)
    rosters.push(...await Promise.all(sides.slice(i, i + 4).map(async (s) => (await getReadiness(s.tag ?? { aid: s.aid }))?.rows ?? [])));
  const home = rosters[sides.findIndex((s) => s.aid === HOME.aid)] ?? [];
  if (!home.length) return null;
  const score = fightScorer(home), moved = await movement(sides.map((s) => s.aid));
  const seen = new Set<number>(); // someone who moved between two rosters the same day counts once
  const list = sides.flatMap((s, i) => rosters[i].flatMap((r): KvkFighter[] => {
    if (seen.has(r.uid)) return [];
    seen.add(r.uid);
    const m = moved.get(r.uid);
    return [{
      uid: r.uid, name: r.name, avatar: r.avatar, aid: s.aid, abbr: s.abbr, ours: s.ours,
      power: r.power ?? 0, score: hundredths(score(r) ?? 0), tc: m?.tc ?? null, kills: m?.kills ?? null,
      killsWeek: m?.kills != null && m.kills7 != null ? Math.max(0, m.kills - m.kills7) : null,
      gain7: m?.power != null && m.power7 != null ? m.power - m.power7 : null,
      quiet: m?.power != null && m.power3 != null ? m.power === m.power3 && (m.kills ?? 0) === (m.kills3 ?? 0) : null,
      troop: r.troop, troopScore: r.troopScore, excl: r.avgExcl == null ? null : hundredths(r.avgExcl), killsRank: r.killsRank || null,
      heroes: r.heroes.map((h) => ({ name: h.name, excl: h.excl })),
    }];
  })).sort((a, b) => b.score - a.score || b.power - a.power);
  const place = { us: 0, them: 0 };
  for (const f of list) if (++place[f.ours ? "us" : "them"] > WITH_HEROES) f.heroes = [];
  return { sides, list };
}
