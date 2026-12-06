import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { findAlliance, NO_ALLIANCE } from "@/lib/config";
import { getAllianceSummaries, getDashboard } from "@/lib/stats";
import { readLastRun } from "@/lib/lastRun";
import { fmt, when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Columns, Empty, Note, PageHeader, Placeholder, Problem, Section, Stat, StatGrid, Tag } from "@/components/kit";
import { Delta, RankMove } from "@/components/Delta";
import { TrendChart } from "@/components/TrendChart";
import { GrowthDistribution } from "@/components/charts";
import { MembersTable } from "@/components/MembersTable";
import { MemberLink } from "@/components/Avatar";
import { AllianceSwitcher } from "@/components/AllianceSwitcher";
import { Insights } from "@/components/Insights";
import { Breakdowns } from "@/components/Breakdowns";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { ReadinessSection } from "@/components/ReadinessSection";
import { getReadiness, readinessInsights } from "@/lib/readiness";
import { AllianceTabs } from "@/components/AllianceTabs";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ShowMore } from "@/components/ShowMore";

export default function AlliancePage({ params }: PageProps<"/[tag]">) {
  return (
    <Suspense fallback={<><Placeholder /><Placeholder className="h-[400px]" /></>}>
      <Dashboard params={params} />
    </Suspense>
  );
}

async function Dashboard({ params }: { params: PageProps<"/[tag]">["params"] }) {
  const { tag: raw } = await params;
  const alliance = findAlliance(decodeURIComponent(raw));
  if (!alliance) notFound();
  await connection(); // read the database at request time, not at build time

  const [d, summaries, readiness, lastRun] = await Promise.all([
    getDashboard(alliance.tag), getAllianceSummaries(), getReadiness(alliance.tag), readLastRun("snapshot")]);
  const failed = lastRun && !lastRun.ok ? (
    <Problem>
      <strong>Last snapshot attempt failed</strong> ({when(lastRun.at)}): {lastRun.message}
    </Problem>
  ) : null;
  const switcher = <AllianceSwitcher alliances={summaries} current={alliance.tag} />;

  if (!d) {
    return (
      <>
        {switcher}
        {failed}
        <Empty card>
          No snapshots of [{alliance.tag}] yet. Run <code className="font-mono text-[12.5px]">npm run snapshot</code> to take the first one.
        </Empty>
      </>
    );
  }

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

  return (
    <>
      {switcher}
      <PageHeader
        title={<><Tag>{d.tag}</Tag> {d.name}</>}
        sub={<>
          {d.abbr && d.abbr !== d.tag && <>In game now as <span className="text-foreground">[{d.abbr}]</span> · </>}
          Kingdom #{d.kid} · updated {when(d.takenAt)} · {d.series.length} day{d.series.length === 1 ? "" : "s"} of history
          {d.aliases.length > 1 && (
            <span className="mt-0.5 block">
              Also seen as {[...new Set(d.aliases.slice(0, -1).reverse().map((a) => `[${a.abbr ?? "?"}] ${a.name ?? ""}`.trim()))]
                .filter((x) => x !== `[${d.abbr ?? "?"}] ${d.name ?? ""}`.trim()).join(", ")}
            </span>
          )}
        </>}
      />
      <AllianceTabs tag={d.tag} current="overview" />

      {failed}
      {!failed && d.ageHours > 30 && (
        <Problem>
          <strong>No new snapshot for {Math.floor(d.ageHours / 24)}d {Math.round(d.ageHours % 24)}h.</strong>{" "}
          The scheduled snapshot job may not be running.
        </Problem>
      )}

      {d.historyDays < 7 && (
        <Note>
          Tracking started {when(d.firstAt)}. The 7- and 30-day numbers compare against the earliest
          snapshot until there&apos;s enough history, and flat-power flags need at least two days.
        </Note>
      )}

      <StatGrid>
        {kpis.map(([label, value, foot], i) => (
          // five tiles in a 2-column phone grid: let the last one span the row
          <Stat key={label} label={label} value={value} foot={foot} className={cn(i === kpis.length - 1 && "col-span-2 md:col-span-1")} />
        ))}
      </StatGrid>

      <Section title="Insights">
        <Insights items={[...d.insights, ...(readiness ? readinessInsights(readiness) : [])]} />
      </Section>

      <Columns>
        <Section title="Alliance power">
          <TrendChart
            label="Alliance power by day"
            emptyText="The trend line appears after the second daily snapshot."
            points={d.series.filter((s) => s.power != null).map((s) => ({
              date: s.date, value: s.power!, note: `${s.count} members`,
            }))}
          />
        </Section>
        <Section title="Growth spread" description={d.historyDays < 7 ? <>Members by % power gained since {d.base7} (less than a week tracked).</> : "Members by % power gained over the last 7 days."}>
          <GrowthDistribution pct7={d.members.map((m) => m.pct7)} since={d.base7} />
        </Section>
      </Columns>

      <Section title="Members" flush>
        <MembersTable members={d.members} fileStem={`${d.tag}-${d.series[d.series.length - 1].date}`} />
      </Section>

      <Breakdowns data={d.breakdowns} />

      {readiness && <ReadinessSection r={readiness} />}

      <Columns>
        <Section title="Kingdom alliances" flush>
          {d.board.length ? (
            <ShowMore rows={d.board.length} noun="alliances" wide={15}>
              <Table className={EDGE}>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={cn(TH, NUM)}>#</TableHead>
                    <TableHead className={TH}>Alliance</TableHead>
                    <TableHead className={cn(TH, NUM)}>Power</TableHead>
                    <TableHead className={cn(TH, NUM)}>7d</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.board.map((r) => (
                    <TableRow key={`${r.rank}-${r.abbr}`}
                      className={r.ours ? "bg-brand-soft hover:bg-brand-soft" : r.tracked ? "bg-well hover:bg-well" : "hover:bg-well"}>
                      <TableCell className={NUM}>
                        {r.rank} <RankMove now={r.rank} was={r.rankWas} />
                      </TableCell>
                      <TableCell>
                        <div className="max-w-40 truncate sm:max-w-64 lg:max-w-none" title={`[${r.abbr}] ${r.name}`}>
                          {r.tracked && !r.ours
                            ? <Link href={`/${r.abbr}`} className="hover:underline"><span className="font-mono text-xs font-semibold">[{r.abbr}]</span> {r.name}</Link>
                            : <><span className="font-mono text-xs font-semibold">[{r.abbr}]</span> {r.name}</>}
                        </div>
                      </TableCell>
                      <TableCell className={NUM}>{fmt(r.score)}</TableCell>
                      <TableCell className={NUM}><Delta value={r.d7} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ShowMore>
          ) : <Empty>No kingdom board data yet.</Empty>}
        </Section>

        <Section title="Left in the last 30 days" flush>
          {d.left.length ? (
            <ShowMore rows={d.left.length} noun="members" phone={5} wide={10}>
              <Table className={EDGE}>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={TH}>Member</TableHead>
                    <TableHead className={cn(TH, NUM)}>Power</TableHead>
                    <TableHead className={cn(TH, NUM, "hidden sm:table-cell")}>Last seen</TableHead>
                    <TableHead className={TH}>Now</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.left.map((m) => (
                    <TableRow key={m.uid} className="hover:bg-well">
                      <TableCell>
                        <div className="max-w-40 sm:max-w-56">
                          <MemberLink uid={m.uid} name={m.name} avatar={m.avatar} gid={m.gid} size={28} />
                        </div>
                      </TableCell>
                      <TableCell className={NUM}>{fmt(m.power)}</TableCell>
                      <TableCell className={cn(NUM, "hidden sm:table-cell")}>{m.lastSeen}</TableCell>
                      <TableCell>
                        {m.nowIn
                          ? <Badge variant="info" asChild><Link href={`/${m.nowIn}`}>→ {m.nowIn}</Link></Badge>
                          : m.nowOutside
                            ? <span className="flex flex-col items-start gap-0.5">
                                <Badge variant="muted">{m.nowOutside === NO_ALLIANCE ? "No alliance" : `→ ${m.nowOutside}`}</Badge>
                                {m.powerNow != null && <span className="font-mono text-xs text-muted-foreground">{fmt(m.powerNow)} now</span>}
                              </span>
                            : <span className="text-muted-foreground">–</span>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ShowMore>
          ) : <Empty>Nobody has left since tracking started.</Empty>}
        </Section>
      </Columns>
    </>
  );
}
