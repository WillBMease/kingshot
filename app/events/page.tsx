import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getBoardTracker, getEvent, listEvents, type BoardStatus } from "@/lib/events";
import { readLastRun } from "@/lib/lastRun";
import { fmt, when } from "@/lib/format";
import { AllianceShareTable } from "@/components/AllianceShareTable";
import { Empty, Note, PageHeader, Placeholder, Problem, Section } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Events" };

export default function EventsPage() {
  return (
    <Suspense fallback={<Placeholder className="h-[400px]" />}>
      <Body />
    </Suspense>
  );
}

async function Body() {
  await connection();
  const [list, lastRun, tracker] = await Promise.all([listEvents(12), readLastRun("events"), getBoardTracker()]);
  const details = (await Promise.all(list.map((e) => getEvent(e.eventId)))).filter((d) => d != null);
  return (
    <>
      <PageHeader
        title="Kingdom events"
        sub={<>
          Officer Project, Armament Competition, All Out and Strongest Governor boards for kingdom #2567
          {lastRun && <> · checked {when(lastRun.at)}</>}
        </>}
      />
      {lastRun && !lastRun.ok && <Problem><strong>Last event check failed:</strong> {lastRun.message}</Problem>}
      <Note>
        MightPulse captures each board once, shortly before the event ends, and keeps the top 100. Boards are checked
        every hour, so a new one shows up here soon after MightPulse publishes it.
      </Note>
      <BoardTracker rows={tracker} />
      {details.length ? (
        <div className="grid gap-3 md:grid-cols-2 sm:gap-4">
          {details.map((e) => (
            <Card key={e.eventId} className="gap-3 pb-0">
              <CardHeader>
                <CardTitle className="text-[15px] font-semibold">
                  <Link href={`/events/${e.slug}/${e.dateKey}`} className="underline-offset-2 hover:underline">{e.title}</Link>
                </CardTitle>
                <CardDescription className="text-[13px]">
                  {e.rowCount} players listed · last place {fmt(e.cutoff)} ·{" "}
                  {e.isFinal ? "final result" : e.minutesBeforeEnd != null ? `captured ${e.minutesBeforeEnd} min before the end` : "capture time unknown"}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0">
                <AllianceShareTable rows={e.alliances} limit={5} />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : <Empty card>No event boards stored yet. They&apos;re checked every hour.</Empty>}
    </>
  );
}

/** "Dec 18" or "Dec 18–19" in game time (UTC); the end is exclusive midnight. */
function days(beginAt: string, endAt: string) {
  const f = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const a = f(Date.parse(beginAt)), b = f(Date.parse(endAt) - 1);
  return a === b ? a : a.split(" ")[0] === b.split(" ")[0] ? `${a}–${b.split(" ")[1]}` : `${a} – ${b}`;
}

function BoardTracker({ rows }: { rows: BoardStatus[] }) {
  return (
    <Section title="Board tracker" flush
      description="The four event types with published boards. Most weeks only one or two of them run, so long quiet stretches are normal.">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="px-4 pb-2 font-medium">Event</th>
            <th className="px-2 pb-2 font-medium">Now</th>
            <th className="hidden px-2 pb-2 font-medium sm:table-cell">Next on the calendar</th>
            <th className="px-4 pb-2 text-right font-medium">Latest board</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t">
              <td className="px-4 py-2.5 font-medium">{r.name}</td>
              <td className="px-2 py-2.5">
                {r.running ? <Badge variant="info">running · ends {when(r.running.endAt)}</Badge>
                  : r.awaiting ? <Badge variant="warn">ended · board pending</Badge>
                  : <span className="text-muted-foreground">–</span>}
                {r.next && <span className="mt-1 block text-xs text-muted-foreground sm:hidden">next {days(r.next.beginAt, r.next.endAt)}</span>}
              </td>
              <td className="hidden px-2 py-2.5 sm:table-cell">
                {r.next ? days(r.next.beginAt, r.next.endAt) : <span className="text-muted-foreground">not announced yet</span>}
              </td>
              <td className="px-4 py-2.5 text-right">
                {r.last ? <Link href={r.last.href} className="underline-offset-2 hover:underline">{r.last.short.split(" · ")[1] ?? r.last.short}</Link>
                  : <span className="text-muted-foreground">none yet</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
