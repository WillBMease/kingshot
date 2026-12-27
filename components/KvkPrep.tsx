// Sections of /kvk/prep: what to use on each day, what everything is worth, and what last season shows.
import { KID } from "@/lib/config";
import { DISPLAY_TZ, fmt } from "@/lib/format";
import { percent } from "@/lib/kvkInsights";
import type { Live, Outlook } from "@/lib/kvkOutlook";
import { each, inline, PREP_DAYS, PREP_ITEMS, prepDayAt, prepText, type PrepDates } from "@/lib/kvkPrep";
import { cn } from "@/lib/utils";
import { CopyButton } from "./CopyButton";
import { Section } from "./kit";
import { EDGE, NUM, STICKY, TH } from "./table-kit";
import { Badge } from "./ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const DAY = 86_400_000;
/** "Sun, Dec 27, 4 PM PST": days change at 00:00 UTC, which is the afternoon before in the US. */
export const startsAt = (ms: number) => new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", timeZone: DISPLAY_TZ, timeZoneName: "short" });
const dayStart = (d: PrepDates, day: number) => startsAt(d.start + (day - 1) * DAY);

export function DaysSection({ dates, outlook, now }: { dates: PrepDates | null; outlook: Outlook | null; now: number }) {
  const today = dates ? prepDayAt(dates, now) : 0;
  const label = (day: number) => (dates ? `starts ${dayStart(dates, day)}, 00:00 UTC` : null);
  return (
    <Section title="What to use on each day"
      description={<>Everything scores the same on any day it counts, so the day matters less than saving it for these five. Follow the list and nothing is wasted.</>}>
      <ol className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-5 xl:gap-x-5">
        {PREP_DAYS.map((d) => {
          const best = PREP_ITEMS.filter((i) => i.best === d.day), also = PREP_ITEMS.filter((i) => i.best !== d.day && i.days.includes(d.day));
          const share = outlook?.facts?.days[d.day - 1].share;
          return (
            <li key={d.day} className="border-t border-grid py-4 first:border-t-0 md:[&:nth-child(2)]:border-t-0 xl:border-t-0">
              <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">Day {d.day} · {d.short}{today === d.day && <Badge variant="info">Today</Badge>}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {dates ? dayStart(dates, d.day) : d.theme}{share != null && <> · {percent(share)} of a kingdom&apos;s points</>}
              </p>
              <ul className="mt-2 space-y-1 text-[13px]">
                {best.map((i) => <li key={i.key} className="flex justify-between gap-3"><span>{i.label}</span><span className="font-mono text-xs text-muted-foreground">{each(i)}</span></li>)}
              </ul>
              {also.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Also counts: {also.map(inline).join(", ")}.</p>}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 border-t border-grid pt-3 text-xs text-muted-foreground">
        Points are per item, per hour of speedup, or per point of score gained. Speedups for training troops pay off on day 4 through the troops themselves.
        Items like Truegold only matter once you have them.
      </p>
      <CopyButton text={prepText([1, 2, 3, 4, 5], label)} label="Copy the week for alliance chat" className="mt-3 h-9 px-3" />
    </Section>
  );
}

export function PointsTable() {
  return (
    <Section flush title="What everything is worth" description="The marked day is where the guides say to use it; a dot means it scores the same there.">
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(TH, STICKY)}>Item</TableHead>
            <TableHead className={cn(TH, "text-right")}>Points</TableHead>
            {PREP_DAYS.map((d) => <TableHead key={d.day} className={cn(TH, "px-1 text-center sm:px-2")} title={d.theme}><span className="sr-only">Day </span>{d.day}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {PREP_ITEMS.map((i) => (
            <TableRow key={i.key} className="group/row border-grid hover:bg-well">
              <TableCell className={cn(STICKY, "max-w-44 whitespace-normal sm:max-w-none")}>{i.label}{i.one && <sup title="Listed by one of the two guides">1</sup>}</TableCell>
              <TableCell className={NUM}>{each(i)}{i.per && <span className="text-muted-foreground">/h</span>}</TableCell>
              {PREP_DAYS.map((d) => (
                <TableCell key={d.day} className="px-1 text-center sm:px-2">
                  {i.best === d.day ? <span className="inline-block rounded bg-info-soft px-1.5 py-0.5 text-[11px] font-semibold text-info">use</span>
                    : i.days.includes(d.day) ? <span className="text-muted-foreground"><span aria-hidden>●</span><span className="sr-only">counts</span></span> : null}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="px-(--card-spacing) py-3 text-xs text-muted-foreground">
        <sup>1</sup> Listed by one guide only. From community guides (
        <a className="underline underline-offset-2" href="https://kingshotmastery.com/guides/kingshot-kvk-prep-guide" target="_blank" rel="noreferrer">prep guide</a>,{" "}
        <a className="underline underline-offset-2" href="https://kingshotguide.org/guide/kingshot-kvk-event" target="_blank" rel="noreferrer">KvK event</a>
        ), read December 26, 2026, not from the game. Check the event page in the game before spending something rare.
      </p>
    </Section>
  );
}

export function LessonsSection({ o }: { o: Outlook }) {
  const f = o.facts, t = o.typical;
  if (!f) return null;
  const heavy = [...f.days].sort((a, b) => b.share - a.share)[0], early = f.days[1];
  return (
    <Section flush title={<>What season {o.season} shows</>}
      description={<>From {f.pairs.toLocaleString("en-US")} finished pairs. Day {heavy.day} is worth the most ({percent(heavy.share)} of a kingdom&apos;s points). Whoever led after day {early.day} went on
        to win {percent(early.leaderWon)} of the time{f.sweeps >= 0.05 && <>, and in {percent(f.sweeps)} of pairs one side won all five days</>}.</>}>
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={TH}>Day</TableHead>
            <TableHead className={cn(TH, "text-right")} title="Share of a kingdom's preparation points">Share</TableHead>
            <TableHead className={cn(TH, "text-right")} title="How often the kingdom leading after this day won the preparation phase">Leader won</TableHead>
            <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title="How often the winner of this one day won the preparation phase">Day winner won</TableHead>
            {t && <TableHead className={cn(TH, "text-right")} title={`Middle score of the season's ${t.n} newest kingdoms`}>New kingdoms</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {f.days.map((d) => (
            <TableRow key={d.day} className="border-grid">
              <TableCell>{d.day}<span className="text-muted-foreground max-sm:hidden"> · {PREP_DAYS[d.day - 1].short}</span></TableCell>
              <TableCell className={NUM}>{percent(d.share)}</TableCell>
              <TableCell className={NUM}>{percent(d.leaderWon)}</TableCell>
              <TableCell className={cn(NUM, "hidden sm:table-cell")}>{percent(d.winnerWon)}</TableCell>
              {t && <TableCell className={NUM}>{fmt(t.days[d.day - 1])}</TableCell>}
            </TableRow>
          ))}
          {t && (
            <TableRow className="border-grid font-semibold">
              <TableCell>Total</TableCell><TableCell /><TableCell /><TableCell className="hidden sm:table-cell" />
              <TableCell className={NUM}>{fmt(t.total)}</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {t && (
        <p className="px-(--card-spacing) py-3 text-xs text-muted-foreground">
          &ldquo;New kingdoms&rdquo; is the middle of the {t.n} newest ones that season, which were about as old as #{KID} is now. Half of them finished between {fmt(t.low)} and {fmt(t.high)}.
        </p>
      )}
    </Section>
  );
}

/** Once days are finished: where we stand and how often that was enough. */
export function LiveNote({ live, opponent }: { live: Live; opponent: number }) {
  const lead = live.ours - live.theirs, days = live.day === 1 ? "day 1" : `${live.day} days`;
  return (
    <Section title={<>After {days}</>}>
      <p className="text-[13px]">
        {lead === 0 ? <>We&apos;re level with #{opponent}.</> : <>We&apos;re <strong className={lead > 0 ? "text-good" : "text-bad"}>{lead > 0 ? "ahead" : "behind"} by {fmt(Math.abs(lead))}</strong> ({percent(Math.abs(live.ours / live.theirs - 1))}).</>}
        {live.odds && live.day < 5 && <> Last season {live.odds.won} of the {live.odds.n} kingdoms closest to this position at this point won the preparation phase ({percent(live.odds.won / live.odds.n)}).</>}
        {live.day === 5 && <> {lead > 0 ? "We won the preparation phase, so we attack on battle day." : lead < 0 ? "They won the preparation phase, so the battle is in our kingdom." : null}</>}
      </p>
    </Section>
  );
}
