// Governor gear and charms. Each of the six pieces boosts one troop type and has up to three charm
// slots. The API gives each charm as an id: hundreds digit = troop (1 infantry, 2 cavalry, 3 archer),
// the rest = charm level (e.g. 214 = a level 14 cavalry charm). An empty list means the slots aren't unlocked.
import type { GovGearItem } from "./profile.ts";

export type Troop = "infantry" | "cavalry" | "archer";
export const TROOPS: Troop[] = ["infantry", "cavalry", "archer"];
export const TROOP_LABEL: Record<Troop, string> = { infantry: "Infantry", cavalry: "Cavalry", archer: "Archer" };

/** The two pieces of each troop type, in the order shown. */
export const GOV_SLOTS: Record<Troop, string[]> = {
  infantry: ["Chest", "Legs"],
  cavalry: ["Helmet", "Charm"],
  archer: ["Weapon", "Accessory"],
};
const TROOP_BY_ID: Record<number, Troop> = { 1: "infantry", 2: "cavalry", 3: "archer" };

export function decodeCharm(id: number): { troop: Troop | null; level: number } {
  return { troop: TROOP_BY_ID[Math.floor(id / 100)] ?? null, level: id % 100 };
}

/** Charm levels for one piece (empty = slots locked). */
export const charmLevels = (i: GovGearItem) => i.gems.map((g) => decodeCharm(g).level);

export type CharmSummary = {
  slots: number;          // charm slots unlocked (normally 18)
  total: number;          // sum of all charm levels
  avg: number | null;
  min: number | null;
  byTroop: Record<Troop, { avg: number | null; levels: number[] }>;
};

export function charmSummary(items: GovGearItem[] | null): CharmSummary | null {
  if (!items?.length) return null;
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const byTroop = Object.fromEntries(TROOPS.map((t) => {
    const levels = items.filter((i) => GOV_SLOTS[t].includes(i.slot)).flatMap(charmLevels);
    return [t, { avg: avg(levels), levels }];
  })) as CharmSummary["byTroop"];
  const all = items.flatMap(charmLevels);
  return {
    slots: all.length, total: all.reduce((a, b) => a + b, 0), avg: avg(all),
    min: all.length ? Math.min(...all) : null, byTroop,
  };
}

/** Rarity color key for a governor gear piece, from its quality number (2 green … 5 gold, 6+ red). */
export function govRarity(i: GovGearItem): "red" | "gold" | "purple" | "blue" | "green" | "grey" {
  const q = i.quality ?? 0;
  return q >= 6 ? "red" : q === 5 ? "gold" : q === 4 ? "purple" : q === 3 ? "blue" : q === 2 ? "green" : "grey";
}

/** The API names governor gear tiers by color; players know them by rarity (Gold = Mythic). */
const TIER_NAMES: Record<string, string> = { Green: "Uncommon", Blue: "Rare", Purple: "Epic", Gold: "Mythic", Red: "Legendary" };
export function tierName(tier: string | null): string {
  if (!tier) return "–";
  const [color, ...rest] = tier.split(" ");
  return [TIER_NAMES[color] ?? color, ...rest].join(" ");
}
