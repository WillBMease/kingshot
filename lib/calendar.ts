// The in-game event calendar collected by scripts/calendar.ts.
import { db } from "./db.ts";
import { KID } from "./config.ts";

export type CalendarEvent = {
  name: string; category: string; whenText: string | null;
  beginAt: string; endAt: string;            // end is exclusive (midnight UTC after the last day)
  boardHref: string | null;                  // stored results board for this run of the event, if any
};

type Row = { name: string; category: string | null; when_text: string | null; begin_at: string; end_at: string; event_id: string | null };

/** Events that ended in the last `pastDays` days, are running, or are upcoming, ordered by start. */
export async function getCalendar(pastDays = 7): Promise<{ events: CalendarEvent[]; now: number }> {
  const { rows } = await (await db()).query<Row>(
    `SELECT c.name, c.category, c.when_text, c.begin_at, c.end_at, e.event_id
     FROM roster.calendar c
     LEFT JOIN LATERAL (
       SELECT event_id FROM roster.events e
       WHERE e.kid = c.kid AND lower(e.name) = lower(c.name) AND e.begin_at >= c.begin_at AND e.begin_at < c.end_at
       ORDER BY e.begin_at LIMIT 1
     ) e ON true
     WHERE c.kid = $1 AND c.end_at > now() - make_interval(days => $2)
     ORDER BY c.begin_at, c.end_at, c.name`, [KID, pastDays]);
  const events = rows.map((r) => {
    const [slug, dateKey] = r.event_id?.split(":") ?? [];
    return {
      name: r.name, category: r.category ?? "Other", whenText: r.when_text,
      beginAt: new Date(r.begin_at).toISOString(), endAt: new Date(r.end_at).toISOString(),
      boardHref: slug && dateKey ? `/events/${slug}/${dateKey}` : null,
    };
  });
  return { events, now: Date.now() };
}
