// How preparation points are earned, by day. The game doesn't publish this anywhere we can read, so it comes
// from two community guides read 2026-12-26: kingshotmastery.com (KvK prep guide) and kingshotguide.org
// (KvK event). They agree on everything here except the entries marked `one`, which only the first lists.
import type { CalendarEvent } from "./calendar.ts";

export type PrepItem = {
  key: string; label: string; unit: string; points: number;
  days: number[];   // the days it scores on, always for the same points
  best: number;     // the day the guides say to use it
  one?: true;       // listed by one guide only
  per?: number;     // points are for this many of the unit (hours of speedup are entered, minutes score)
};

export const PREP_ITEMS: PrepItem[] = [
  { key: "build", label: "Construction speedups", unit: "hours", points: 30, per: 60, days: [1, 2, 5], best: 1 },
  { key: "research", label: "Research speedups", unit: "hours", points: 30, per: 60, days: [1, 2, 5], best: 2 },
  { key: "charm", label: "Governor charm score", unit: "score gained", points: 70, days: [1, 3, 4], best: 1 },
  { key: "intel", label: "Watchtower intel missions", unit: "missions", points: 6000, days: [1, 3, 5], best: 1 },
  { key: "truegold", label: "Truegold", unit: "used on buildings", points: 2000, days: [1, 2, 5], best: 1 },
  { key: "tempered", label: "Tempered Truegold", unit: "used on buildings", points: 30000, days: [1, 2, 5], best: 1, one: true },
  { key: "dust", label: "Truegold Dust", unit: "used on research", points: 1000, days: [1, 2, 5], best: 2, one: true },
  { key: "roulette", label: "Hero Roulette", unit: "spins", points: 8000, days: [2, 3], best: 2 },
  { key: "mythic", label: "Mythic hero shards", unit: "shards", points: 3040, days: [2, 3], best: 2 },
  { key: "epic", label: "Epic hero shards", unit: "shards", points: 1220, days: [2, 3], best: 2 },
  { key: "rare", label: "Rare hero shards", unit: "shards", points: 350, days: [2, 3], best: 2 },
  { key: "emblem", label: "Master Emblems", unit: "emblems", points: 6000, days: [2, 3], best: 2, one: true },
  { key: "advmark", label: "Advanced Taming Marks", unit: "marks", points: 15000, days: [3, 5], best: 3 },
  { key: "mark", label: "Common Taming Marks", unit: "marks", points: 1150, days: [3, 5], best: 3 },
  { key: "pet", label: "Pet advancement score", unit: "score gained", points: 50, days: [3, 5], best: 3 },
  { key: "t10", label: "T10 troops trained", unit: "troops", points: 60, days: [4], best: 4 },
  { key: "t9", label: "T9 troops trained", unit: "troops", points: 45, days: [4], best: 4 },
  { key: "t8", label: "T8 troops trained", unit: "troops", points: 35, days: [4], best: 4 },
  { key: "t7", label: "T7 troops trained", unit: "troops", points: 25, days: [4], best: 4 },
  { key: "t6", label: "T6 troops trained", unit: "troops", points: 18, days: [4], best: 4 },
  { key: "gather", label: "Bread or wood gathered", unit: "millions", points: 2000, days: [2, 4, 5], best: 2, one: true },
  { key: "gear", label: "Governor gear score", unit: "score gained", points: 36, days: [5], best: 5 },
  { key: "mithril", label: "Mithril", unit: "used", points: 40000, days: [4, 5], best: 5 },
  { key: "widget", label: "Exclusive gear widgets", unit: "widgets", points: 8000, days: [4, 5], best: 5 },
  { key: "hammer", label: "Forgehammers", unit: "hammers", points: 4000, days: [4, 5], best: 5 },
];

export const PREP_DAYS = [
  { day: 1, theme: "City Construction", short: "Building" },
  { day: 2, theme: "Basic Skills Up", short: "Research & heroes" },
  { day: 3, theme: "Pet Training", short: "Pets" },
  { day: 4, theme: "Hero Development", short: "Troops" },
  { day: 5, theme: "Power Boost", short: "Gear" },
] as const;

/**
 * Points that open each day's three personal chests, from one guide (kingshotmastery.com, read 2026-12-27).
 * It also says the last chest of each day gives a Kingdom Medal, needed for the event's final reward.
 */
export const CHESTS: readonly (readonly [number, number, number])[] = [
  [30_000, 100_000, 200_000], [40_000, 120_000, 270_000], [80_000, 150_000, 300_000], [80_000, 150_000, 300_000], [40_000, 130_000, 250_000],
];
/** How many of a day's chests these points open. */
export const chestsAt = (day: number, points: number) => CHESTS[day - 1].filter((c) => points >= c).length;

/** The label inside a sentence: "hero roulette", but "T9 troops trained" and "Truegold". */
export const inline = (i: PrepItem) => (/^T\d|gold/i.test(i.label) ? i.label : i.label.toLowerCase());

/** Points for one of the item's units, written out in full. */
export const each = (i: PrepItem) => (i.points * (i.per ?? 1)).toLocaleString("en-US");

export const pointsFor = (i: PrepItem, amount: number) => Math.round(amount * (i.per ?? 1) * i.points);

const DAY = 86_400_000;
export type PrepDates = { start: number; battle: number; known: boolean };

/**
 * When the preparation starts: from the live scores once they're up, otherwise two days (matching) into the
 * game calendar's KvK entry. Days change at 00:00 UTC, and cross-kingdom teleporting opens the day after
 * preparation at 10:00 UTC.
 */
export function prepDates(dayOneAt: string | null | undefined, calendar: CalendarEvent[]): PrepDates | null {
  const at = (start: number, known: boolean) => ({ start, battle: start + 5 * DAY + 10 * 3_600_000, known });
  if (dayOneAt) return at(Date.parse(dayOneAt), true);
  // The calendar also lists a short announcement under the same name, so take the longest.
  const kop = calendar.filter((e) => /kingdom of power/i.test(e.name)).map((e) => ({ from: Date.parse(e.beginAt), len: Date.parse(e.endAt) - Date.parse(e.beginAt) }))
    .filter((e) => e.len >= 7 * DAY).sort((a, b) => b.from - a.from)[0];
  if (!kop) return null;
  const start = kop.from + 2 * DAY;
  return new Date(start).getUTCDay() === 1 ? at(start, false) : null;
}

/** Which preparation day it is (1–5), 0 before it starts, 6 once it's over. */
export const prepDayAt = (d: PrepDates, now: number) => (now >= d.battle ? 6 : Math.max(0, Math.min(5, Math.floor((now - d.start) / DAY) + 1)));
/** When a day's points stop counting. Day 5 runs on until teleporting opens: last season's ended at 10:00 UTC on battle day. */
export const prepDayEnd = (d: PrepDates, day: number) => (day >= 5 ? d.battle : d.start + day * DAY);

/** Ready-to-paste reminder for one day, or for all five. */
export function prepText(days: number[], label: (day: number) => string | null): string {
  return days.map((d) => {
    const use = d === 4 ? ["train as many troops as you can, highest tier first"] : PREP_ITEMS.filter((i) => i.best === d && !i.one).map((i) => inline(i).replace("advancement score", "advancement").replace(/ score$/, " upgrades"));
    const l = label(d);
    return `KvK day ${d}${l ? ` (${l})` : ""}: ${use.join(", ")}.`;
  }).join("\n");
}
