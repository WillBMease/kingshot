// The live preparation score on /kvk: how fast each side is scoring, what it takes to catch up, and which
// of our alliances are carrying it.
import { KID } from "@/lib/config";
import { fmt, when } from "@/lib/format";
import { goals } from "@/lib/kvkGoals";
import { effort, elapsedShare, pace } from "@/lib/kvkPace";
import { prepDates, prepDayAt } from "@/lib/kvkPrep";
import { getFighters } from "@/lib/kvkFighters";
import { getReadings } from "@/lib/kvkProgress";
import { getOutlook } from "@/lib/kvkOutlook";
import type { Kvk } from "@/lib/events";
import { cn } from "@/lib/utils";
import { ScoreRace } from "./charts";
import { Countdown } from "./Countdown";
import { Section, Stat, StatGrid } from "./kit";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, STICKY, TH } from "./table-kit";
import { Badge } from "./ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const DAY = 86_400_000;
const hourly = (n: number) => `${fmt(Math.round(n))}/h`;

export async function PaceSection({ k, opponent, now }: { k: Kvk; opponent: number; now: number }) {
  const dates = prepDates(k.days.find((d) => d.day === 1)?.beginAt, []);
  if (!dates) return null;
  const readings = await getReadings(k.season), p = pace(readings, dates.start, dates.battle);
  if (!p) return null;
  const [fighters, outlook] = await Promise.all([getFighters(opponent), getOutlook(opponent)]);
  const running = now < dates.battle, shares = outlook?.facts?.days.map((d) => d.share) ?? [0.21, 0.19, 0.15, 0.24, 0.2];
  const sides = (fighters?.sides ?? []).filter((s) => s.ours).map((s) => { const m = fighters!.list.filter((f) => f.aid === s.aid); return { aid: s.aid, abbr: s.abbr, power: s.power ?? m.reduce((a, f) => a + f.power, 0), members: m.length }; });
  const perPower = outlook?.winning && outlook.power ? goals(outlook.winning.won, outlook.power, shares, [])?.perPower ?? null : null;
  const rows = effort(readings, KID, sides, perPower, elapsedShare(p.at, dates.start, dates.battle, shares));
  const points = [{ at: dates.start, label: "Start", us: 0, them: 0 }, ...readings.filter((r) => r.at > dates.start).map((r) => ({ at: r.at, label: when(new Date(r.at).toISOString()), us: r.ours, them: r.theirs }))];
  const today = Math.max(1, Math.min(5, prepDayAt(dates, p.at))), behind = p.ahead === "them", gap = Math.abs(p.ours - p.theirs);
  return (
    <>
      <StatGrid cols={4}>
        <Stat label="Our pace" value={p.recent ? hourly(p.recent.ours) : "–"} foot={p.recent ? `Last ${Math.round(p.recent.hours)} hours` : "Needs a few hours of readings"} />
        <Stat label="Their pace" value={p.recent ? hourly(p.recent.theirs) : "–"} foot={p.recent && p.closing != null ? (p.closing ? (behind ? "We're catching up" : "They're catching up") : behind ? "Pulling away" : "We're pulling away") : undefined} />
        <Stat label={behind ? "To catch up" : "They need"} value={running && p.catchUp ? <>+{hourly(p.catchUp)}</> : "–"} foot={running && p.catchUp ? (behind ? "More than they score, until the end" : "More than us, to catch up") : p.ahead ? undefined : "Level"} />
        <Stat label="Time left" value={<span className="text-lg sm:text-xl">{running ? <Countdown to={dates.battle} now={now} /> : "Finished"}</span>} foot={running ? "Until points stop counting" : undefined} />
      </StatGrid>
      <Section title="The race so far" description={<>{gap ? <>{behind ? `#${opponent} is` : "We're"} ahead by {fmt(gap)}</> : "It's level"} as of {when(new Date(p.at).toISOString())}. Checked about every hour.
        {p.burst && p.burst.points > 0 && <> The biggest hour of the last day was {p.burst.ours ? "ours" : "theirs"}: {fmt(p.burst.points)} around {when(new Date(p.burst.at).toISOString())}.</>}</>}>
        <ScoreRace points={points} us={`#${KID} (us)`} them={`#${opponent}`} days={Array.from({ length: today }, (_, i) => ({ at: dates.start + i * DAY, label: `Day ${i + 1}` })).filter((d) => d.at <= p.at)} />
      </Section>
      {rows.length > 1 && (
        <Section flush title="Who's carrying it" description="Each alliance's points next to what its share of our power would predict. 100% is its fair share, so anything well under has points left to give.">
          <ShowMore rows={rows.length} noun="alliances">
            <Table className={EDGE}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={cn(TH, STICKY)}>Alliance</TableHead>
                  <TableHead className={cn(TH, "text-right")}>Points</TableHead>
                  <TableHead className={cn(TH, "text-right")}>Each member</TableHead>
                  <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title="Points over about the last day">Last day</TableHead>
                  {perPower != null && <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title="Where it would be by now on the way to last season's winning score">Goal by now</TableHead>}
                  <TableHead className={cn(TH, "text-right")}>Fair share</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.aid} className="border-grid">
                    <TableCell className={cn(STICKY, "font-mono text-xs font-semibold")}>[{r.tag}]</TableCell>
                    <TableCell className={NUM}>{fmt(r.score)}</TableCell>
                    <TableCell className={NUM}>{fmt(Math.round(r.each))}</TableCell>
                    <TableCell className={cn(NUM, "hidden sm:table-cell")}>{r.day != null ? fmt(r.day) : "–"}</TableCell>
                    {perPower != null && <TableCell className={cn(NUM, "hidden sm:table-cell")}>{fmt(Math.round(r.aim ?? 0))}</TableCell>}
                    <TableCell className="text-right"><Badge variant={r.fair >= 1.1 ? "good" : r.fair < 0.8 ? "warn" : "muted"}>{Math.round(r.fair * 100)}%</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ShowMore>
        </Section>
      )}
    </>
  );
}
