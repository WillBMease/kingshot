// The kingdom leaderboards MightPulse publishes (top 100 each), shared by the collectors and pages.

export type BoardKey = (typeof BOARDS)[number]["key"];
export type BoardGroup = "Power" | "Fighting" | "Alliances" | "Progress" | "Ancient Trial";

/** `type` is the game's number for the board, as stored with member profiles (0: not seen yet, nobody has masters). */
export const BOARDS = [
  { key: "personal_power", type: 3, label: "Total power", group: "Power" },
  { key: "hero_total", type: 8, label: "Heroes (with gear)", group: "Power" },
  { key: "single_hero", type: 7, label: "Best single hero", group: "Power" },
  { key: "hero_no_equip", type: 12, label: "Heroes (no gear)", group: "Power" },
  { key: "hero_equip", type: 13, label: "Hero gear", group: "Power" },
  { key: "gov_gear", type: 14, label: "Governor gear", group: "Power" },
  { key: "gov_charm", type: 15, label: "Charms", group: "Power" },
  { key: "troop_power", type: 9, label: "Troops", group: "Power" },
  { key: "building_power", type: 10, label: "Buildings", group: "Power" },
  { key: "research_power", type: 11, label: "Research", group: "Power" },
  { key: "pet_power", type: 16, label: "Pets", group: "Power" },
  { key: "master_power", type: 0, label: "Masters", group: "Power" },
  { key: "kills", type: 4, label: "Kills", group: "Fighting" },
  { key: "rebel_conquest", type: 6, label: "Rebel Conquest", group: "Fighting" },
  { key: "mystic_trial", type: 20, label: "Mystic Trial", group: "Fighting" },
  { key: "town_center", type: 5, label: "Town Center", group: "Progress" },
  { key: "island_prosperity", type: 18, label: "Island prosperity", group: "Progress" },
  { key: "migrant_score", type: 19, label: "Migrant score", group: "Progress" },
  { key: "coliseum", type: 21, label: "Coliseum", group: "Ancient Trial" },
  { key: "forest_of_life", type: 22, label: "Forest of Life", group: "Ancient Trial" },
  { key: "crystal_cave", type: 23, label: "Crystal Cave", group: "Ancient Trial" },
  { key: "knowledge_nexus", type: 24, label: "Knowledge Nexus", group: "Ancient Trial" },
  { key: "molten_fort", type: 25, label: "Molten Fort", group: "Ancient Trial" },
  { key: "radiant_spire", type: 26, label: "Radiant Spire", group: "Ancient Trial" },
  { key: "alliance_power", type: 1, label: "Alliance power", group: "Alliances" },
  { key: "alliance_kills", type: 2, label: "Alliance kills", group: "Alliances" },
] as const satisfies { key: string; type: number; label: string; group: BoardGroup }[];

export const GROUPS: BoardGroup[] = ["Power", "Fighting", "Progress", "Ancient Trial", "Alliances"];
export const boardOf = (key: string | null | undefined) => BOARDS.find((b) => b.key === key);
export const isAllianceBoard = (key: string) => key.startsWith("alliance_");

/** Stage number behind an Ancient Trial score: the game adds 10,000 × the trial's number to it. */
const stage = (score: number) => score % 10_000;
const isTrial = (key: string) => boardOf(key)?.group === "Ancient Trial";

/** "37-9" for Ancient Trial floors, "TC30", otherwise null (show the plain number). */
export function scoreLabel(key: string, score: number | null): string | null {
  if (score == null) return null;
  if (key === "town_center") return `TC${score}`;
  const s = stage(score);
  return isTrial(key) && s > 0 ? `${Math.ceil(s / 10)}-${((s - 1) % 10) + 1}` : null;
}
