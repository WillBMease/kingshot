// Our chances in the preparation phase and what to expect from it, from last season's finished pairs.
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { KID } from "./config.ts";
import { getKvk, type Kvk } from "./events.ts";
import { LONG, pastPairs } from "./kingdomAge.ts";
import { dayFacts, leadOf, oddsAfter, prepOdds, typicalScore, winningScore, type DayFacts, type Odds, type Similar, type Typical, type Winning } from "./kvkOdds.ts";

export type Outlook = { season: number; odds: Odds | null; facts: DayFacts | null; typical: Typical | null; winning: Winning | null; power: number | null }; // `power`: our top 100 alliances together

/** Before any points: odds from the two kingdoms' strengths. `opponent` null = only what last season says in general. */
export async function getOutlook(opponent: number | null): Promise<Outlook | null> {
  "use cache: remote";
  cacheLife(LONG);
  const past = await pastPairs();
  if (!past) return null;
  const us = past.latest.get(KID), them = opponent != null ? past.latest.get(opponent) : undefined;
  return {
    season: past.season, facts: dayFacts(past.pairs),
    odds: us && them ? prepOdds(past.pairs, leadOf(us, them)) : null,
    typical: typicalScore(past.pairs), winning: winningScore(past.pairs), power: us?.top_alliances ?? null,
  };
}

export type Live = { day: number; ours: number; theirs: number; odds: Similar | null };

/** Points over the finished preparation days, and how often kingdoms with that lead went on to win. */
export async function getLive(): Promise<Live | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const done = finishedDays(await getKvk());
  if (!done) return null;
  const past = await pastPairs();
  return { ...done, odds: past ? oddsAfter(past.pairs, done.day, done.ours, done.theirs) : null };
}

/** Totals over the days that have ended, counting from day 1 with none missing. */
export function finishedDays(k: Pick<Kvk, "days"> | null): { day: number; ours: number; theirs: number } | null {
  let day = 0, ours = 0, theirs = 0;
  for (const d of [...(k?.days ?? [])].sort((a, b) => a.day - b.day)) {
    if (d.day !== day + 1 || !/ended/i.test(d.status ?? "") || d.ours == null || d.theirs == null) break;
    day = d.day; ours += Number(d.ours); theirs += Number(d.theirs);
  }
  return day ? { day, ours, theirs } : null;
}
