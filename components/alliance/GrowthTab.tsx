import { fmt } from "@/lib/format";
import { getAlliancePower } from "@/lib/power";
import { AlliancePower } from "@/components/PowerBreakdown";
import { getGrowthHistory, type GrowthHistory } from "@/lib/history";
import type { Insight } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { Columns, Empty, Section } from "@/components/kit";
import { TrendChart } from "@/components/TrendChart";
import { GrowthDistribution } from "@/components/charts";
import { Breakdowns } from "@/components/Breakdowns";
import { Insights } from "@/components/Insights";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TabProps } from "./AllianceTabPage";

/** Power, headcount and the typical member over time; week-by-week gainers; how the roster is spread. */
export async function GrowthTab({ alliance, d }: TabProps) {
  const [g, power] = await Promise.all([getGrowthHistory(alliance), alliance.kind === "tracked" ? getAlliancePower(alliance.tag) : null]);
  const weeks: Insight[] = g.windows.map((w) => ({
    tone: w.of && w.grew / w.of >= 0.7 ? "good" : "info",
    title: `${w.from} → ${w.to}`,
    detail: `${w.grew} of ${w.of} members grew. Biggest gains:`,
    members: w.gainers.filter((x) => x.gain > 0).map((x) => ({
      uid: x.uid, name: x.name, avatar: x.avatar, note: `+${fmt(x.gain)}${x.pct != null ? ` (${x.pct.toFixed(1)}%)` : ""}`,
    })),
  }));

  return (
    <>
      <Section title="Alliance power">
        <TrendChart
          ranges
          hourly={d.cadence === "daily" ? undefined : d.hourly.filter((h) => h.power != null).map((h) => ({ date: h.at, value: h.power!, note: h.count != null ? `${h.count} members` : undefined }))}
          label="Alliance power by day"
          emptyText="The trend line appears after the second daily snapshot."
          points={g.days.filter((s) => s.power != null).map((s) => ({ date: s.date, value: s.power!, note: `${s.count} members` }))}
        />
      </Section>

      {power && <AlliancePower views={power} members={d.members} />}

      <Columns>
        <Section title="Members" description="Roster size at the end of each day.">
          <TrendChart ranges whole valueLabel="Members" label="Members by day" emptyText="Appears after the second day of tracking."
            points={g.days.filter((s) => s.count != null).map((s) => ({ date: s.date, value: s.count! }))} />
        </Section>
        <Section title="Typical member" description="Median member power: half the roster is above it.">
          <TrendChart ranges valueLabel="Median" label="Median member power by day" emptyText="Appears after the second day of tracking."
            points={g.days.filter((s) => s.median != null).map((s) => ({ date: s.date, value: s.median! }))} />
        </Section>
      </Columns>

      <Section title="Growth spread" description={d.historyDays < 7 ? <>Members by % power gained since {d.base7} (less than a week tracked).</> : "Members by % power gained over the last 7 days."}>
        <GrowthDistribution pct7={d.members.map((m) => m.pct7)} since={d.base7} />
      </Section>

      <Section title="Week by week" description="Members in the alliance at both ends of each week, newest first.">
        {weeks.length ? <Insights items={weeks} /> : <Empty>Appears after the second day of tracking.</Empty>}
      </Section>

      <Section title="Town Center mix" flush description="How many members are at each Town Center level, one roster per week.">
        <TcMix g={g} />
      </Section>

      <Breakdowns data={d.breakdowns} />
    </>
  );
}

const SHOW_LEVELS = 8;

function TcMix({ g }: { g: GrowthHistory }) {
  if (!g.tc.length || !g.tcLevels.length) return <Empty>No Town Center data yet.</Empty>;
  const levels = g.tcLevels.slice(0, SHOW_LEVELS);
  const lower = g.tcLevels.length > SHOW_LEVELS ? g.tcLevels[SHOW_LEVELS] : null;
  const rest = (c: Record<string, number>) => g.tcLevels.slice(SHOW_LEVELS).reduce((a, l) => a + (c[l] ?? 0), 0);
  return (
    <div className="overflow-x-auto">
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={TH}>Roster</TableHead>
            {levels.map((l) => <TableHead key={l} className={cn(TH, NUM)}>TC{l}</TableHead>)}
            {lower != null && <TableHead className={cn(TH, NUM)}>≤TC{lower}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {g.tc.map((s, i) => {
            const prev = g.tc[i + 1];
            const cell = (n: number, was: number | undefined) => (
              <>
                {n || <span className="text-muted-foreground">·</span>}
                {prev && was != null && n !== was && (
                  <span className="ml-1 text-[11px] text-muted-foreground">{n > was ? "+" : "−"}{Math.abs(n - was)}</span>
                )}
              </>
            );
            return (
              <TableRow key={s.date}>
                <TableCell className="font-mono text-xs">{s.date}</TableCell>
                {levels.map((l) => <TableCell key={l} className={NUM}>{cell(s.counts[l] ?? 0, prev ? prev.counts[l] ?? 0 : undefined)}</TableCell>)}
                {lower != null && <TableCell className={NUM}>{cell(rest(s.counts), prev ? rest(prev.counts) : undefined)}</TableCell>}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
