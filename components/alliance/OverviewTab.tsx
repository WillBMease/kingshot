import { refBase } from "@/lib/alliance-ref";
import { CENSUS_TOP, WATCH_TOP } from "@/lib/config";
import { fmt } from "@/lib/format";
import { getReadiness, readinessInsights } from "@/lib/readiness";
import { cn } from "@/lib/utils";
import { Columns, Note, Section, Stat, StatGrid } from "@/components/kit";
import { Delta } from "@/components/Delta";
import { TrendChart } from "@/components/TrendChart";
import { GrowthDistribution } from "@/components/charts";
import { Insights } from "@/components/Insights";
import type { TabProps } from "./AllianceTabPage";

/** The at-a-glance page: headline numbers, the strongest findings (each linking to its tab), power trend. */
export async function OverviewTab({ alliance, d }: TabProps) {
  const readiness = alliance.kind === "tracked" ? await getReadiness(alliance.tag) : null;
  const growing = d.members.filter((m) => (m.d7 ?? 0) > 0).length;
  const flat3 = d.members.filter((m) => (m.flatDays ?? 0) >= 3).length;
  const flat7 = d.members.filter((m) => (m.flatDays ?? 0) >= 7).length;
  const kpis: [string, React.ReactNode, React.ReactNode][] = [
    ["Alliance power", fmt(d.power), <><Delta value={d.power7} /> since {d.base7}</>],
    ["Members", d.count, `+${d.joined7} joined · −${d.left7} left (7d)`],
    ["Kingdom rank", d.powerRank ? `#${d.powerRank}` : "–", "by alliance power"],
    ["Growing this week", `${growing}/${d.members.length}`, "members with 7d power gain"],
    ["No growth 3d+", flat3, `${flat7} flat for 7+ days`],
  ];
  const base = refBase(alliance);
  const readinessItems = readiness ? readinessInsights(readiness).map((i) => ({ ...i, link: "readiness" })) : [];

  return (
    <>
      {alliance.kind === "watch" && (
        <Note>
          {d.cadence === "hourly"
            ? <>One of the top {WATCH_TOP} alliances in the kingdom. Its roster (power, Town Center, kills, rank) is
              checked every hour so members moving between alliances stay visible.</>
            : <>Outside the top {WATCH_TOP} (but in the top {CENSUS_TOP}), so its roster (power, Town Center, kills,
              rank) is checked once a day: enough to follow growth and who comes and goes, but not when members are online.</>}{" "}
          Heroes and gear are only collected for our own alliances.
        </Note>
      )}
      {alliance.kind === "tracked" && d.historyDays < 7 && (
        <Note>
          Tracking started {d.series[0]?.date}. The 7- and 30-day numbers compare against the earliest
          snapshot until there&apos;s enough history, and flat-power flags need at least two days.
        </Note>
      )}

      <StatGrid cols={alliance.kind === "tracked" ? 5 : 4}>
        {kpis.slice(0, alliance.kind === "tracked" ? 5 : 4).map(([label, value, foot], i) => (
          // five tiles in a 2-column phone grid: let the last one span the row
          <Stat key={label} label={label} value={value} foot={foot} className={cn(i === 4 && "col-span-2 md:col-span-1")} />
        ))}
      </StatGrid>

      {d.insights.length + readinessItems.length > 0 && (
        <Section title="Insights">
          <Insights items={[...d.insights, ...readinessItems]} base={base} limit={6} />
        </Section>
      )}

      <Columns>
        <Section title="Alliance power">
          <TrendChart
            hourly={d.cadence === "daily" ? undefined : d.hourly.filter((h) => h.power != null).map((h) => ({ date: h.at, value: h.power!, note: h.count != null ? `${h.count} members` : undefined }))}
            label="Alliance power by day"
            emptyText="The trend line appears after the second daily snapshot."
            points={d.series.filter((s) => s.power != null).map((s) => ({ date: s.date, value: s.power!, note: `${s.count} members` }))}
          />
        </Section>
        <Section title="Growth spread" description={d.historyDays < 7 ? <>Members by % power gained since {d.base7} (less than a week tracked).</> : "Members by % power gained over the last 7 days."}>
          <GrowthDistribution pct7={d.members.map((m) => m.pct7)} since={d.base7} />
        </Section>
      </Columns>
    </>
  );
}
