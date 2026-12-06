import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getEvent, listEvents } from "@/lib/events";
import { readLastRun } from "@/lib/lastRun";
import { fmt, when } from "@/lib/format";
import { AllianceShareTable } from "@/components/AllianceShareTable";
import { Empty, Note, PageHeader, Placeholder, Problem } from "@/components/kit";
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
  const [list, lastRun] = await Promise.all([listEvents(12), readLastRun("events")]);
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
        MightPulse captures each board once, shortly before the event ends, and keeps the top 100. New boards show up
        here the day after an event ends.
      </Note>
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
      ) : <Empty card>No event boards stored yet. They&apos;re collected daily.</Empty>}
    </>
  );
}
