// One of the other top alliances in the kingdom: its hourly basic roster (no hero/gear profiles),
// power trend, members and who joined or left.
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getWatchDashboard } from "@/lib/stats";
import { CENSUS_TOP, tagOfAid, TRACKED_AIDS, WATCH_TOP } from "@/lib/config";
import { fmt, when } from "@/lib/format";
import { Columns, Empty, Note, PageHeader, Placeholder, Section, Stat, StatGrid } from "@/components/kit";
import { Delta } from "@/components/Delta";
import { TrendChart } from "@/components/TrendChart";
import { ActiveHours } from "@/components/ActiveHours";
import { GrowthDistribution } from "@/components/charts";
import { MembersTable } from "@/components/MembersTable";
import { DepartedTable } from "@/components/DepartedTable";

export const metadata = { title: "Alliance" };

export default function WatchedAlliancePage({ params }: PageProps<"/kingdom/[aid]">) {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder /><Placeholder className="h-[400px]" /></>}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: { params: PageProps<"/kingdom/[aid]">["params"] }) {
  const { aid: raw } = await params;
  const aid = Number(raw);
  if (!Number.isSafeInteger(aid)) notFound();
  // IXO and FLO have their own, fuller pages.
  if (TRACKED_AIDS.has(aid)) redirect(`/${tagOfAid(aid)}`);
  await connection();
  const d = await getWatchDashboard(aid);
  const back = { href: "/kingdom", label: "Kingdom" };
  if (!d) {
    return (
      <>
        <PageHeader title="Alliance" back={back} />
        <Empty card>
          No roster for this alliance yet. The top {WATCH_TOP} alliances by power are checked every hour, and
          the rest of the top {CENSUS_TOP} once a day.
        </Empty>
      </>
    );
  }

  const growing = d.members.filter((m) => (m.d7 ?? 0) > 0).length;
  const kpis: [string, React.ReactNode, React.ReactNode][] = [
    ["Alliance power", fmt(d.power), <><Delta value={d.power7} /> since {d.base7}</>],
    ["Members", d.count, `+${d.joined7} joined · −${d.left7} left (7d)`],
    ["Kingdom rank", d.powerRank ? `#${d.powerRank}` : "–", "by alliance power"],
    ["Growing this week", `${growing}/${d.members.length}`, "members with 7d power gain"],
  ];
  const others = d.aliases.slice(0, -1).filter((a) => a.abbr !== d.abbr || a.name !== d.name);

  return (
    <>
      <PageHeader
        back={back}
        title={<><span className="font-mono text-[0.8em] font-semibold">[{d.abbr ?? "?"}]</span> {d.name}</>}
        sub={<>
          Kingdom #{d.kid} · updated {when(d.takenAt)} · {d.series.length} day{d.series.length === 1 ? "" : "s"} of history
          {others.length > 0 && (
            <span className="mt-0.5 block">
              Also seen as {[...new Set(others.reverse().map((a) => `[${a.abbr ?? "?"}] ${a.name ?? ""}`.trim()))].join(", ")}
            </span>
          )}
        </>}
      />

      <Note>
        {d.cadence === "hourly"
          ? <>One of the top {WATCH_TOP} alliances in the kingdom. Its roster (power, Town Center, kills, rank) is
            checked every hour so members moving between alliances stay visible.</>
          : <>Outside the top {WATCH_TOP}, so its roster (power, Town Center, kills, rank) is checked once a day:
            enough to follow growth and who comes and goes, but not when members are online.</>}{" "}
        Heroes and gear are only collected for our own alliances.
      </Note>

      <StatGrid cols={4}>
        {kpis.map(([label, value, foot]) => <Stat key={label} label={label} value={value} foot={foot} />)}
      </StatGrid>

      <Columns>
        <Section title="Alliance power">
          <TrendChart
            hourly={d.cadence === "daily" ? undefined : d.hourly.filter((h) => h.power != null).map((h) => ({ date: h.at, value: h.power!, note: h.count != null ? `${h.count} members` : undefined }))}
            label="Alliance power by day"
            emptyText="The trend line appears after the second day of tracking."
            points={d.series.filter((s) => s.power != null).map((s) => ({ date: s.date, value: s.power!, note: `${s.count} members` }))}
          />
        </Section>
        <Section title="Growth spread" description={d.historyDays < 7 ? <>Members by % power gained since {d.base7}.</> : "Members by % power gained over the last 7 days."}>
          <GrowthDistribution pct7={d.members.map((m) => m.pct7)} since={d.base7} />
        </Section>
      </Columns>

      {d.cadence === "hourly" && (
        <Section title="Active hours" description="When members are on, by hour of the day.">
          <ActiveHours pulse={d.pulse} />
        </Section>
      )}

      <Section title="Members" flush>
        <MembersTable members={d.members} fileStem={`${(d.abbr ?? String(aid)).replace(/[^\w-]/g, "")}-${d.series.at(-1)!.date}`} />
      </Section>

      <Section title="Left in the last 30 days" flush>
        <DepartedTable left={d.left} />
      </Section>
    </>
  );
}
