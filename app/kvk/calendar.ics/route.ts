// The KvK week as a calendar file, so phones can remind people of each preparation day and battle day.
import { connection } from "next/server";
import { getCalendar } from "@/lib/calendar";
import { getKvk } from "@/lib/events";
import { calendarFile } from "@/lib/kvkBattle";
import { prepDates, prepText } from "@/lib/kvkPrep";

export async function GET() {
  await connection();
  const [k, { events, now }] = await Promise.all([getKvk(), getCalendar()]);
  const dates = k && !k.bye && k.opponent != null ? prepDates(k.days.find((d) => d.day === 1)?.beginAt, events) : null;
  if (!dates) return new Response("No KvK dates yet.", { status: 404 });
  const days = [1, 2, 3, 4, 5].map((day) => ({ day, text: prepText([day], () => null), from: dates.start + (day - 1) * 86_400_000 }));
  return new Response(calendarFile(dates, k!.opponent!, days, now), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="kvk.ics"', "Cache-Control": "public, max-age=900" } });
}
