import { Suspense, type CSSProperties } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getCalendar, type CalendarEvent } from "@/lib/calendar";
import { readLastRun } from "@/lib/lastRun";
import { KID } from "@/lib/config";
import { when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Columns, Empty, PageHeader, Placeholder, Problem, Section, Subhead } from "@/components/kit";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Calendar" };

const DAY = 86_400_000;
const PAST_DAYS = 2;  // timeline columns before today
const MAX_DAYS = 21;  // timeline width cap

export default function CalendarPage() {
  return (
    <Suspense fallback={<Placeholder className="h-[400px]" />}>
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
const catBadge = (c: string) => (c === "Events" ? "info" : c === "Deals" ? "warn" : "muted") as "info" | "warn" | "muted";
/** Timeline bar colours: events = info, deals = warn, everything else = good. */
const catBar = (c: string) =>
  c === "Events" ? "bg-info-soft text-info ring-info"
  : c === "Deals" ? "bg-warn-soft text-warn ring-warn"
  : "bg-good-soft text-good ring-good";

function Cat({ e }: { e: CalendarEvent }) {
  return e.category === e.name ? null : <Badge variant={catBadge(e.category)}>{e.category}</Badge>;
}

function Name({ e }: { e: CalendarEvent }) {
  return e.boardHref
    ? <Link href={e.boardHref} className="font-medium underline-offset-2 hover:underline">{e.name}</Link>
    : <span className="font-medium">{e.name}</span>;
}

/** One event in a list: name + type on the left, the key time on the right, details underneath. */
function Item({ e, right, detail }: { e: CalendarEvent; right?: React.ReactNode; detail: React.ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><Name e={e} /><Cat e={e} /></div>
        <div className="mt-0.5 text-xs text-muted-foreground">{detail}</div>
      </div>
      {right != null && <div className="shrink-0 pt-px text-right font-mono text-[13px] whitespace-nowrap">{right}</div>}
    </li>
  );
}

function Timeline({ events, now }: { events: CalendarEvent[]; now: number }) {
  const start = Math.floor(now / DAY) * DAY - PAST_DAYS * DAY;
  const lastEnd = Math.max(...events.map((e) => Date.parse(e.endAt)));
  const n = Math.min(MAX_DAYS, Math.max(7, Math.ceil((lastEnd - start) / DAY)));
  const end = start + n * DAY;
  const rows = events.filter((e) => Date.parse(e.endAt) > start && Date.parse(e.beginAt) < end);
  const cols = Array.from({ length: n }, (_, i) => start + i * DAY);
  const today = Math.floor(now / DAY) * DAY;
  const grid: CSSProperties = { gridTemplateColumns: `minmax(130px, 210px) repeat(${n}, minmax(30px, 1fr))` };
  const row = "grid min-h-[26px] items-center *:row-start-1";

  return (
    <div className="overflow-x-auto">
      <div className="grid gap-[3px]" style={{ minWidth: 130 + n * 30 }}>
        <div className={cn(row, "min-h-[34px]")} style={grid}>
          <div className="sticky left-0 z-20 self-stretch bg-card" />
          {cols.map((t) => {
            const d = new Date(t);
            const isToday = t === today;
            return (
              <div key={t} title={gameDay(t)}
                className={cn("rounded-md py-0.5 text-center text-[11px] leading-tight text-muted-foreground", isToday && "bg-brand-soft text-brand")}>
                <span className="block">{d.toLocaleDateString("en-US", { weekday: "narrow", timeZone: "UTC" })}</span>
                <b className={cn("block font-mono text-xs font-semibold", isToday ? "text-brand" : "text-foreground")}>{d.getUTCDate()}</b>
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
            <div key={`${e.name}|${e.beginAt}`} className={row} style={grid}>
              <div className="sticky left-0 z-20 self-stretch truncate bg-card pr-2.5 text-[13px] leading-[26px]"><Name e={e} /></div>
              {cols.map((t, i) => (
                <div key={t} className={cn("self-stretch border-l border-grid", t === today && "bg-brand-soft/60")} style={{ gridColumn: i + 2 }} />
              ))}
              <div
                className={cn(
                  "z-[1] mx-px h-5 overflow-hidden rounded-[5px] px-1.5 font-mono text-[11px] leading-5 font-semibold whitespace-nowrap ring-1 ring-inset",
                  catBar(e.category),
                  state === "past" && "opacity-40",
                  state === "live" && "outline-2 outline-offset-1 outline-brand",
                )}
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
      <PageHeader
        title="Event calendar"
        sub={<>Kingdom #{KID} · game days run 00:00–24:00 UTC{lastRun?.ok && <> · checked {when(lastRun.at)}</>}</>}
      />
      {lastRun && !lastRun.ok && <Problem><strong>Last calendar check failed:</strong> {lastRun.message}</Problem>}

      {!events.length ? (
        <Empty card>No calendar yet. It&apos;s collected every hour.</Empty>
      ) : (
        // Phones: the lists first (now, coming up, ended), timeline last. Laptops: timeline on top.
        <div className="flex flex-col">
          <Section
            className="order-last md:order-first"
            title="Timeline"
            description={<>
              Columns are game days (UTC); a game day starts at {when(new Date(Math.ceil(now / DAY) * DAY).toISOString()).split(", ")[1]}.
              Hover a bar for exact times. Linked names have a stored results board.
            </>}
          >
            <Timeline events={events} now={now} />
          </Section>

          <Columns className="lg:grid-rows-[auto_1fr]">
            <Section title="Happening now" className="self-start lg:col-start-2 lg:row-start-1">
              {live.length ? (
                <ul className="-my-2 divide-y divide-grid">
                  {live.map((e) => (
                    <Item key={`${e.name}|${e.beginAt}`} e={e} right={<>in {span(Date.parse(e.endAt) - now)}</>} detail={<>ends {when(e.endAt)}</>} />
                  ))}
                </ul>
              ) : <p className="text-muted-foreground">Nothing running right now.</p>}
            </Section>

            <Section title="Coming up" className="self-start lg:col-start-1 lg:row-span-2 lg:row-start-1">
              {upcoming.length ? (
                <div className="space-y-3">
                  {[...byStart].map(([day, list]) => (
                    <div key={day}>
                      <Subhead className="mb-0 text-brand">{day}</Subhead>
                      <ul className="divide-y divide-grid">
                        {list.map((e) => (
                          <Item key={`${e.name}|${e.beginAt}`} e={e} right={<>{days(e)}d</>}
                            detail={<>{when(e.beginAt)} · in {span(Date.parse(e.beginAt) - now)}</>} />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : <p className="text-muted-foreground">Nothing announced yet.</p>}
            </Section>

            {ended.length > 0 && (
              <Section title="Recently ended" className="self-start lg:col-start-2 lg:row-start-2">
                <ul className="-my-2 divide-y divide-grid">
                  {ended.map((e) => (
                    <Item key={`${e.name}|${e.beginAt}`} e={e} detail={<>ended {when(e.endAt)}</>} />
                  ))}
                </ul>
              </Section>
            )}
          </Columns>
        </div>
      )}
    </>
  );
}
