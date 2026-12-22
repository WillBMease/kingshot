// The parts of a player's power and the maths on them (no database, so scripts can use it too).

/** Column in roster.power_parts, label, and the API's field name. The order is also that of `ranks`. */
export const PARTS = [
  { key: "troops", label: "Troops", api: "troop_power" },
  { key: "buildings", label: "Buildings", api: "building_power" },
  { key: "research", label: "Research", api: "research_power" },
  { key: "heroes", label: "Heroes", api: "hero_power" },
  { key: "hero_gear", label: "Hero gear", api: "hero_gear_power" },
  { key: "gov_gear", label: "Governor gear", api: "governor_gear_power" },
  { key: "charms", label: "Charms", api: "governor_charm_power" },
  { key: "pets", label: "Pets", api: "pet_power" },
  { key: "masters", label: "Masters", api: "master_power" },
] as const;

/** One day's reading. `values` and `ranks` follow PARTS; null = the player has none of it. */
export type PowerReading = { day: string; at: string; values: (number | null)[]; ranks: (number | null)[] };

export type PowerView = {
  uid: number; now: PowerReading; total: number;
  since: string | null; days: number | null;   // the reading compared with, and how many days back
  change: number[] | null;                     // per part, in PARTS order
  gained: number | null;                       // sum of the changes
};

const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);

export function compareParts(uid: number, now: PowerReading, was: PowerReading | null): PowerView {
  // A part that's missing on one side counts as 0: the API sends null when the player has none.
  const change = was ? now.values.map((v, i) => (v ?? 0) - (was.values[i] ?? 0)) : null;
  return {
    uid, now, total: sum(now.values), change, gained: change ? sum(change) : null,
    since: was?.day ?? null, days: was ? Math.round((Date.parse(now.day) - Date.parse(was.day)) / 86_400_000) : null,
  };
}

export type PartTotal = { key: string; label: string; value: number; share: number; change: number | null };

/** Totals per part over several players. The change covers only players with an earlier reading. */
export function partTotals(views: PowerView[]): PartTotal[] {
  const total = views.reduce((a, v) => a + v.total, 0);
  const compared = views.filter((v) => v.change);
  return PARTS.map((p, i) => {
    const value = views.reduce((a, v) => a + (v.now.values[i] ?? 0), 0);
    return { key: p.key, label: p.label, value, share: total ? value / total : 0,
      change: compared.length ? compared.reduce((a, v) => a + v.change![i], 0) : null };
  });
}

/** The parts that moved most, biggest first, ignoring anything under 2% of the largest move. */
export function movers(v: PowerView, n = 3): { label: string; change: number }[] {
  const all = (v.change ?? []).map((change, i) => ({ label: PARTS[i].label as string, change }))
    .filter((x) => x.change !== 0).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return all.filter((x) => Math.abs(x.change) >= Math.abs(all[0].change) * 0.02).slice(0, n);
}
