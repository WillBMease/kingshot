// Which alliances this app tracks. The first one is the home alliance (the default view).
// Tags can change in game, so each one is pinned to its permanent alliance id (aid): the snapshot
// script warns if a tag starts pointing at a different alliance, and the kingdom board matches by aid.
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

/** Where-are-they-now label for a member who left and isn't in any alliance. */
export const NO_ALLIANCE = "no alliance";

export const TRACKED_AIDS = new Set(ALLIANCES.map((a) => a.aid));
