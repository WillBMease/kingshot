// Which alliances this app tracks. The first one is the home alliance (the default view).
// `tag` is this app's permanent name for the alliance (URLs, stored snapshots), not its in-game tag:
// leaders rename the alliance and change its 3-letter tag for fun (IXO → BRB for a day), so
// everything is fetched and matched by the permanent alliance id (aid). The in-game tag and name
// are stored with each snapshot and shown where they differ.
export type TrackedAlliance = { tag: string; aid: number; label: string };

export const KID = Number(process.env.ROSTER_KID ?? 2567);

export const ALLIANCES: TrackedAlliance[] = [
  { tag: "IXO", aid: 257600014, label: "Main" },
  { tag: "FLO", aid: 257600426, label: "Sister · farms" },
];

export const HOME = ALLIANCES[0];

export function findAlliance(tag: string): TrackedAlliance | undefined {
  return ALLIANCES.find((a) => a.tag.toLowerCase() === tag.toLowerCase());
}

/** UTC hour [IXO] opens each Bear Trap (from the alliance manifesto); used to guess which day a screenshot is from. */
export const BEAR_HOURS: Record<1 | 2, number> = { 1: 14, 2: 20 };

/** Where-are-they-now label for a member who left and isn't in any alliance. */
export const NO_ALLIANCE = "no alliance";

export const TRACKED_AIDS = new Set(ALLIANCES.map((a) => a.aid));

/** The other alliances in the top WATCH_TOP by power get hourly basic rosters too (scripts/refresh.ts). */
export const WATCH_TOP = 15;
/**
 * Alliances ranked below WATCH_TOP down to CENSUS_TOP get one basic roster a day (main metrics only:
 * power, Town Center, kills, rank, name), so nearly every active player in the kingdom is findable.
 * 100 is as deep as the kingdom board goes.
 */
export const CENSUS_TOP = 100;

/** Once a KvK opponent is known, its top OPPONENT_TOP alliances get a full roster each day (scripts/kvk.ts). */
export const OPPONENT_TOP = 15;

/**
 * Kingdoms within NEIGHBOR_RANGE numbers of ours get their stats and top-100 boards stored daily
 * (scripts/neighbors.ts): KvK pairs kingdoms of about the same age, and kingdoms open in number order.
 */
export const NEIGHBOR_RANGE = 18;

/** Each neighbour's top NEIGHBOR_ALLIANCES alliances get a basic roster daily, so their players can be browsed. */
export const NEIGHBOR_ALLIANCES = 10;

/** Our tag for a tracked alliance id, or undefined for anyone else. */
export function tagOfAid(aid: number | null | undefined): string | undefined {
  return aid == null ? undefined : ALLIANCES.find((a) => a.aid === Number(aid))?.tag;
}

/**
 * SQL condition for roster.watch_snapshots rows of our own kingdom. Other kingdoms' alliances (a KvK
 * opponent's) are stored there too; rows from before the kid column have it NULL.
 */
export const HOME_WATCH = `(kid IS NULL OR kid = ${KID})`;
