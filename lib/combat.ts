// Combat strength of the kingdom's top alliances, side by side, from their latest full profiles
// (ours daily; the other top alliances daily since lib/fullRosters.ts). Averages are over each
// alliance's core: its CORE strongest members by power, the ones who rally and garrison, so farm
// accounts and new joiners don't drag the numbers down.
import { db } from "./db.ts";
import { ALLIANCES, HOME, HOME_WATCH } from "./config.ts";
import { stepLabel } from "./govEstimate.ts";
import { getReadiness, govCalibration, type ReadinessRow } from "./readiness.ts";

export const CORE = 30;

export type CombatRow = {
  key: string; abbr: string | null; name: string | null; href: string; ours: boolean; home: boolean;
  power: number | null;            // alliance power (whole alliance)
  core: number;                    // members averaged (up to CORE)
  coreTop: number | null;          // combined power of the core
  troop: { median: string; tgShare: number }; // the middle member's best troop; share with Truegold troops
  gov: { step: number | null; label: string | null; estShare: number };   // average governor gear rung
  charm: { avg: number | null; estShare: number };
  excl: number | null;             // average exclusive gear level across the defense lineup
  enh: number | null;              // average hero gear enhancement
  red: number;                     // Red hero gear pieces in the core
  takenAt: string;
};

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const troopName = (s: number) => (s > 10 ? `TG${s - 10}` : s > 0 ? `T${s}` : "–");

function summarize(rows: ReadinessRow[], ladder: [number, string][]) {
  const core = [...rows].sort((a, b) => (b.power ?? 0) - (a.power ?? 0)).slice(0, CORE);
  const scores = core.map((r) => r.troopScore).filter((s) => s > 0).sort((a, b) => a - b);
  const gov = core.filter((r) => r.govStep != null), charm = core.filter((r) => r.charmAvg != null);
  const step = avg(gov.map((r) => r.govStep));
  return {
    core: core.length,
    coreTop: core.reduce((a, r) => a + (r.power ?? 0), 0) || null,
    troop: {
      median: scores.length ? troopName(scores[Math.floor((scores.length - 1) / 2)]) : "–",
      tgShare: scores.length ? scores.filter((s) => s > 10).length / scores.length : 0,
    },
    gov: { step, label: step != null ? stepLabel(step, ladder) : null, estShare: gov.length ? gov.filter((r) => r.gearEst).length / gov.length : 0 },
    charm: { avg: avg(charm.map((r) => r.charmAvg)), estShare: charm.length ? charm.filter((r) => r.charmEst).length / charm.length : 0 },
    excl: avg(core.map((r) => r.avgExcl)),
    enh: avg(core.map((r) => r.avgEnh)),
    red: core.reduce((a, r) => a + r.red, 0),
  };
}

let cache: { at: number; rows: CombatRow[] } | null = null;

/** Our alliances and every other home-kingdom alliance with full profiles from the last 3 days, by power. */
export async function getCombatComparison(): Promise<CombatRow[]> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.rows;
  const pool = await db();
  const { rows: others } = await pool.query<{ aid: string; abbr: string | null; name: string | null; power: string | null }>(
    `SELECT DISTINCT ON (aid) aid, abbr, name, power FROM roster.watch_snapshots s
     WHERE kind = 'full' AND taken_at > now() - interval '3 days' AND ${HOME_WATCH}
       AND EXISTS (SELECT 1 FROM roster.watch_profiles p WHERE p.snapshot_id = s.id)
     ORDER BY aid, taken_at DESC`);
  const { rows: ours } = await pool.query<{ tag: string; abbr: string | null; alliance_name: string | null; alliance_power: string | null }>(
    `SELECT DISTINCT ON (tag) tag, abbr, alliance_name, alliance_power FROM roster.snapshots
     WHERE tag = ANY($1::text[]) ORDER BY tag, taken_at DESC`, [ALLIANCES.map((a) => a.tag)]);
  const cal = await govCalibration();
  const targets = [
    ...ALLIANCES.map((a) => {
      const s = ours.find((o) => o.tag === a.tag);
      return { who: a.tag as string | { aid: number }, key: a.tag, abbr: s?.abbr ?? a.tag, name: s?.alliance_name ?? null,
        href: `/${a.tag}/readiness`, ours: true, home: a.tag === HOME.tag, power: s?.alliance_power != null ? Number(s.alliance_power) : null };
    }),
    ...others.map((o) => ({ who: { aid: Number(o.aid) }, key: o.aid, abbr: o.abbr, name: o.name,
      href: `/kingdom/${o.aid}/readiness`, ours: false, home: false, power: o.power != null ? Number(o.power) : null })),
  ];
  const out = await Promise.all(targets.map(async (t): Promise<CombatRow | null> => {
    const r = await getReadiness(t.who);
    if (!r || !r.rows.length) return null;
    return { key: t.key, abbr: t.abbr, name: t.name, href: t.href, ours: t.ours, home: t.home, power: t.power,
      takenAt: r.takenAt, ...summarize(r.rows, cal.ladder) };
  }));
  const rows = out.filter((x): x is CombatRow => x != null).sort((a, b) => (b.coreTop ?? 0) - (a.coreTop ?? 0));
  cache = { at: Date.now(), rows };
  return rows;
}
