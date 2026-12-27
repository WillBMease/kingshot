// Who won the castle: 71 finished battles from seasons 23 and 24, kingdoms 2391 to 2508, read from
// MightPulse's public kingdom pages on 2026-12-27 (the API doesn't have them, so this is a fixed snapshot).
// Troop power is each kingdom's total on the day it was read, known for both sides in 67 of them.
export const CASTLE = {
  battles: 71, attackerWon: 47,                     // the attacker is the kingdom that won preparation
  moreTroops: { n: 50, won: 38 }, fewerTroops: { n: 17, won: 7 }, // the attacker's troop power against the defender's
  topAlliance: { n: 49, won: 27 },                  // how often the side with the single strongest alliance ended up with the castle (season 24)
  bigLead: { n: 22, won: 17 }, closePrep: { n: 49, won: 30 },     // preparation won by more than half as much again, or by less
  dayFiveHours: 34, kingAt: 18,                     // all of them: day 5 ran 34 hours, and the king was named at 18:00 UTC
} as const;

/** Of similar battles, how many the side in our position won, by troop power (ours ÷ theirs) and by who attacks. */
export function castleOdds(troops: number, attacking: boolean): { n: number; won: number } {
  const g = (attacking ? troops > 1 : troops < 1) ? CASTLE.moreTroops : CASTLE.fewerTroops;
  return attacking ? { n: g.n, won: g.won } : { n: g.n, won: g.n - g.won };
}
