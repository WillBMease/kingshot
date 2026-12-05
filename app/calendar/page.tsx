import { Suspense, type CSSProperties } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getCalendar, type CalendarEvent } from "@/lib/calendar";
import { readLastRun } from "@/lib/lastRun";
import { KID } from "@/lib/config";
import { when } from "@/lib/format";

export const metadata: Metadata = { title: "Calendar" };

const DAY = 86_400_000;
const PAST_DAYS = 2;  // timeline columns before today
const MAX_DAYS = 21;  // timeline width cap

export default function CalendarPage() {
  return (
    <Suspense fallback={<div className="skeleton" style={{ height: 400 }} />}>
      <Body />
    </Suspense>
  );
}

/** "2d 4h", "5h 10m", "35m". */
function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d) return h ? `${d}d ${h}h` : `${d}d`;
  if (h) return mm ? `${h}h ${mm}m` : `${h}h`;
  return `${mm}m`;
}

const days = (e: CalendarEvent) => Math.round((Date.parse(e.endAt) - Date.parse(e.beginAt)) / DAY);
const gameDay = (t: number) => new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const catClass = (c: string) => (c === "Events" ? "b-new" : c === "Deals" ? "b-warn" : "b-muted");
const catKey = (c: string) => (c === "Events" ? "events" : c === "Deals" ? "deals" : "other");

function Cat({ e }: { e: CalendarEvent }) {
  return e.category === e.name ? null : <span className={`badge ${catClass(e.category)}`}>{e.category}</span>;
}

function Name({ e }: { e: CalendarEvent }) {
  return e.boardHref ? <Link href={e.boardHref}>{e.name}</Link> : <>{e.name}</>;
}

function Timeline({ events, now }: { events: CalendarEvent[]; now: number }) {
  const start = Math.floor(now / DAY) * DAY - PAST_DAYS * DAY;
  const lastEnd = Math.max(...events.map((e) => Date.parse(e.endAt)));
  const n = Math.min(MAX_DAYS, Math.max(7, Math.ceil((lastEnd - start) / DAY)));
  const end = start + n * DAY;
  const rows = events.filter((e) => Date.parse(e.endAt) > start && Date.parse(e.beginAt) < end);
  const cols = Array.from({ length: n }, (_, i) => start + i * DAY);
  const today = Math.floor(now / DAY) * DAY;
  const grid: CSSProperties = { gridTemplateColumns: `minmax(150px, 210px) repeat(${n}, minmax(30px, 1fr))` };

  return (
    <div className="tablewrap">
      <div className="gantt" style={{ minWidth: 210 + n * 30 }}>
        <div className="gantt-row gantt-head" style={grid}>
          <div />
          {cols.map((t) => {
            const d = new Date(t);
            return (
              <div key={t} className={`gantt-day${t === today ? " today" : ""}`} title={gameDay(t)}>
                <span>{d.toLocaleDateString("en-US", { weekday: "narrow", timeZone: "UTC" })}</span>
                <b>{d.getUTCDate()}</b>
              </div>
            );
          })}
        </div>
        {rows.map((e) => {
          const b = Date.parse(e.beginAt), x = Date.parse(e.endAt);
          const from = Math.max(0, Math.floor((b - start) / DAY)) + 2;
          const to = Math.min(n, Math.ceil((x - start) / DAY)) + 2;
          const state = x <= now ? "past" : b <= now ? "live" : "next";
          return (
            <div key={`${e.name}|${e.beginAt}`} className="gantt-row" style={grid}>
              <div className="gantt-label"><Name e={e} /></div>
              {cols.map((t, i) => <div key={t} className={`gantt-cell${t === today ? " today" : ""}`} style={{ gridColumn: i + 2 }} />)}
              <div
                className={`gantt-bar cat-${catKey(e.category)} ${state}`}
                style={{ gridColumn: `${from} / ${to}` }}
                title={`${e.name} · ${e.whenText ?? ""} UTC · ${when(e.beginAt)} – ${when(e.endAt)}`}
              >
                {b < start && <span aria-hidden>‹ </span>}{days(e)}d
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

async function Body() {
  await connection();
  const [{ events, now }, lastRun] = await Promise.all([getCalendar(), readLastRun("calendar")]);
  const live = events.filter((e) => Date.parse(e.beginAt) <= now && Date.parse(e.endAt) > now)
    .sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt));
  const upcoming = events.filter((e) => Date.parse(e.beginAt) > now);
  const ended = events.filter((e) => Date.parse(e.endAt) <= now).reverse();
  const byStart = new Map<string, CalendarEvent[]>();
  for (const e of upcoming) {
    const k = gameDay(Date.parse(e.beginAt));
    byStart.set(k, [...(byStart.get(k) ?? []), e]);
  }

  return (
    <>
      <header className="page">
        <h1>Event calendar</h1>
        <span className="sub">
          Kingdom #{KID} · game days run 00:00–24:00 UTC
          {lastRun?.ok && <> · checked {when(lastRun.at)}</>}
        </span>
      </header>
      {lastRun && !lastRun.ok && <p className="alert" role="alert"><strong>Last calendar check failed:</strong> {lastRun.message}</p>}

      {!events.length ? (
        <div className="panel empty">No calendar yet. It&apos;s collected every hour.</div>
      ) : (
        <>
          <section className="panel">
            <h2>Timeline</h2>
            <p className="sub panel-note">
              Columns are game days (UTC); a game day starts at {when(new Date(Math.ceil(now / DAY) * DAY).toISOString()).split(", ")[1]}.
              Hover a bar for exact times. Linked names have a stored results board.
            </p>
            <Timeline events={events} now={now} />
          </section>

          <div className="cols">
            <section className="panel">
              <h2>Coming up</h2>
              {upcoming.length ? (
                <table>
                  <thead><tr><th>Event</th><th>Type</th><th>Starts</th><th className="num">Length</th></tr></thead>
                  {[...byStart].map(([day, list]) => (
                    <tbody key={day}>
                      <tr className="cal-day"><th colSpan={4}>{day}</th></tr>
                      {list.map((e) => (
                        <tr key={`${e.name}|${e.beginAt}`}>
                          <td><Name e={e} /></td>
                          <td><Cat e={e} /></td>
                          <td>{when(e.beginAt)} <span className="sub">· in {span(Date.parse(e.beginAt) - now)}</span></td>
                          <td className="num">{days(e)}d</td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              ) : <p className="zero">Nothing announced yet.</p>}
            </section>

            <section className="panel">
              <h2>Happening now</h2>
              {live.length ? (
                <table>
                  <thead><tr><th>Event</th><th>Type</th><th>Ends</th></tr></thead>
                  <tbody>
                    {live.map((e) => (
                      <tr key={`${e.name}|${e.beginAt}`}>
                        <td><Name e={e} /></td>
                        <td><Cat e={e} /></td>
                        <td>in {span(Date.parse(e.endAt) - now)} <span className="sub">· {when(e.endAt)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="zero">Nothing running right now.</p>}

              {ended.length > 0 && (
                <>
                  <h2 style={{ marginTop: 20 }}>Recently ended</h2>
                  <table>
                    <thead><tr><th>Event</th><th>Ended</th></tr></thead>
                    <tbody>
                      {ended.map((e) => (
                        <tr key={`${e.name}|${e.beginAt}`}>
                          <td><Name e={e} /></td>
                          <td className="sub">{when(e.endAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
