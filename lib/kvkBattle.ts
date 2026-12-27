// Battle day: when things happen and ready-to-paste messages. The times come from community guides
// (kingshotmastery.com, kingshotguides.com and heaven-guardian.com, read 2026-12-27), except the finish,
// which is when the king was named in all 71 past battles we checked (lib/kvkCastle.ts).
import type { PrepDates } from "./kvkPrep.ts";

const HOUR = 3_600_000;
export type Step = { at: number; until?: number; title: string; text: string; alarm?: true };

/** `dates.battle` is 10:00 UTC on battle day, when teleporting opens. */
export function battleSteps(dates: PrepDates): Step[] {
  const open = dates.battle;
  return [
    { at: open - 12 * HOUR, title: "Shield up", text: "Put a shield on that lasts past the opening, clear your infirmary, and bring gatherers home.", alarm: true },
    { at: open - HOUR, title: "Last hour of preparation points", text: "Use anything left that scores on day 5, then switch heroes, gear and governor gear to your fighting set." },
    { at: open, until: open + 12 * HOUR, title: "Kingdoms open to each other", text: "Teleporting between kingdoms runs until 22:00 UTC. The side that won preparation attacks; everyone else guards cities and helps rallies.", alarm: true },
    { at: open + 2 * HOUR, title: "Castle and turrets open", text: "First rallies should land in the opening minutes. Be online 15 minutes early with full march queues.", alarm: true },
    { at: open + 4.5 * HOUR, title: "Earliest it can end", text: "Guides say one alliance holding the castle for two and a half hours in a row wins on the spot." },
    { at: open + 7 * HOUR, until: open + 8 * HOUR, title: "Expect the finish", text: "Guides say 17:00 UTC, but the king was named at 18:00 UTC in every battle we checked. Stay until the game says it's over." },
    { at: open + 12 * HOUR, title: "Teleporting closes", text: "Be home before this. Shield again if you still have troops in the infirmary." },
  ];
}

/** One message per moment, for alliance chat. `label` turns a time into words. */
export function battleMessages(dates: PrepDates, label: (ms: number) => string): { title: string; text: string }[] {
  const o = dates.battle;
  return [
    { title: "The evening before", text: `KvK battle day is ${label(o)} (10:00 UTC). Tonight: 12 hour shield or longer, heal everyone, gatherers home, fighting gear on. Castle opens ${label(o + 2 * HOUR)} (12:00 UTC). Be online 15 minutes before.` },
    { title: "When the borders open", text: "Borders are open. Keep your shield on unless you're in a rally or garrison. If you're being attacked, call it in chat with your coordinates. Don't fight alone against someone stronger: ask for reinforcements." },
    { title: "Attacking the castle", text: "Join the leader's rally with your best troops, about 50% infantry, 20% cavalry, 30% archers. Your FIRST hero should be Chenko, Amadeus, Yeonwoo or Amane: only the first hero's first skill counts for joiners. One building per player." },
    { title: "Holding the castle", text: "Garrison with about 60% infantry, 20% cavalry, 20% archers. Your FIRST hero should be Saul, Gordon, Howard or Fahd. Don't pull troops out until you're told: refill as soon as you're healed." },
    { title: "Healing", text: "Heal in small batches of about 30 minutes and ask for alliance help on each one. Tap every help request you see: that's the fastest way to get us back in." },
    { title: "Leaders: double rally", text: "Two rallies on the same building, landing 1 to 5 seconds apart. The first breaks the garrison, the second takes the building. Compare march times first and start the slower one earlier." },
  ];
}

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
/** Lines over 75 bytes have to be folded, or some calendars reject the file. */
function fold(line: string): string {
  const out: string[] = [];
  let part = "", size = 0;
  for (const c of line) { const n = new TextEncoder().encode(c).length; if (size + n > 73) { out.push(part); part = ""; size = 0; } part += c; size += n; }
  return [...out, part].join("\r\n ");
}

/** Every preparation day and battle-day moment as a calendar file. */
export function calendarFile(dates: PrepDates, opponent: number, days: { day: number; text: string; from: number }[], now: number): string {
  const event = (id: string, from: number, to: number, title: string, text: string, alarm: boolean) => [
    "BEGIN:VEVENT", `UID:kvk-${opponent}-${id}@nyssa.lol`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(from)}`, `DTEND:${stamp(to)}`, `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(text)}`, "TRANSP:TRANSPARENT",
    ...(alarm ? ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, "TRIGGER:-PT15M", "END:VALARM"] : []), "END:VEVENT",
  ];
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//nyssa.lol//KvK//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:KvK vs ${opponent}`,
    ...days.flatMap((d) => event(`day${d.day}`, d.from, d.from + HOUR, `KvK prep day ${d.day} starts`, d.text, true)),
    ...battleSteps(dates).flatMap((s, i) => event(`battle${i}`, s.at, s.until ?? s.at + HOUR / 2, `KvK: ${s.title}`, s.text, !!s.alarm)),
    "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
