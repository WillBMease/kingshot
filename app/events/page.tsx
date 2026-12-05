import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getEvent, listEvents } from "@/lib/events";
import { readLastRun } from "@/lib/lastRun";
import { fmt, when } from "@/lib/format";
import { AllianceShareTable } from "@/components/AllianceShareTable";

export const metadata: Metadata = { title: "Events" };

export default function EventsPage() {
  return (
    <Suspense fallback={<div className="skeleton" style={{ height: 400 }} />}>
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
      <header className="page">
        <h1>Kingdom events</h1>
        <span className="sub">
          Officer Project, Armament Competition, All Out and Strongest Governor boards for kingdom #2567
          {lastRun && <> · checked {when(lastRun.at)}</>}
        </span>
      </header>
      {lastRun && !lastRun.ok && <p className="alert" role="alert"><strong>Last event check failed:</strong> {lastRun.message}</p>}
      <p className="note">
        MightPulse captures each board once, shortly before the event ends, and keeps the top 100. New boards show up
        here the day after an event ends.
      </p>
      {details.length ? (
        <div className="event-list">
          {details.map((e) => (
            <section key={e.eventId} className="panel event-card">
              <h3><Link href={`/events/${e.slug}/${e.dateKey}`}>{e.title}</Link></h3>
              <p className="sub panel-note">
                {e.rowCount} players listed · last place {fmt(e.cutoff)} ·{" "}
                {e.isFinal ? "final result" : e.minutesBeforeEnd != null ? `captured ${e.minutesBeforeEnd} min before the end` : "capture time unknown"}
              </p>
              <AllianceShareTable rows={e.alliances} limit={5} />
            </section>
          ))}
        </div>
      ) : <div className="panel empty">No event boards stored yet. They&apos;re collected daily.</div>}
    </>
  );
}
