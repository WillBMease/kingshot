// One alliance tab, for our alliances (/IXO/growth) and the rest of the top 100 (/kingdom/123/growth):
// loads the alliance, draws the shared header, switcher and tabs, then the tab's own content.
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import { refBase, refFromParams, type AllianceRef, type AllianceTab } from "@/lib/alliance-ref";
import { CENSUS_TOP, findAlliance, KID, tagOfAid, TRACKED_AIDS, WATCH_TOP } from "@/lib/config";
import { getAllianceSummaries, getDashboard, getWatchDashboard, type Dashboard } from "@/lib/stats";
import { readLastRun } from "@/lib/lastRun";
import { when } from "@/lib/format";
import { Empty, PageHeader, Placeholder, Problem, Tag } from "@/components/kit";
import { AllianceSwitcher } from "@/components/AllianceSwitcher";
import { AllianceTabs, tabsFor } from "@/components/AllianceTabs";
import { OverviewTab } from "./OverviewTab";
import { MembersTab } from "./MembersTab";
import { GrowthTab } from "./GrowthTab";
import { ActivityTab } from "./ActivityTab";
import { ChangesTab } from "./ChangesTab";
import { ReadinessTab } from "./ReadinessTab";
import { ParticipationTab } from "./ParticipationTab";
import { BearTab } from "./BearTab";

export type RouteParams = Promise<{ tag?: string; aid?: string }>;
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export type TabProps = { alliance: AllianceRef; d: Dashboard; sp: Record<string, string | string[] | undefined> };

const TITLE: Record<AllianceTab, string> = {
  overview: "", members: "Members", growth: "Growth", activity: "Activity",
  changes: "Changes", readiness: "Readiness", participation: "Participation", bear: "Bear Trap",
};

export const loadDashboard = (r: AllianceRef, asOf?: string) =>
  r.kind === "tracked" ? getDashboard(r.tag, asOf) : getWatchDashboard(r.aid, asOf);

export async function tabMetadata(params: RouteParams, tab: AllianceTab): Promise<Metadata> {
  const p = await params;
  const name = p.tag != null ? `[${findAlliance(decodeURIComponent(p.tag))?.tag ?? decodeURIComponent(p.tag).toUpperCase()}]` : "Alliance";
  if (tab !== "overview") return { title: `${name} ${TITLE[tab]}` };
  return p.tag != null ? {} : { title: name }; // our alliances: the site's default title already names them
}

export function AllianceTabPage({ params, searchParams, tab }: { params: RouteParams; searchParams?: SearchParams; tab: AllianceTab }) {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder /><Placeholder className="h-[400px]" /></>}>
      <Body params={params} searchParams={searchParams} tab={tab} />
    </Suspense>
  );
}

async function Body({ params, searchParams, tab }: { params: RouteParams; searchParams?: SearchParams; tab: AllianceTab }) {
  const p = await params;
  const alliance = refFromParams(p);
  if (!alliance) {
    // Our own alliances have their own, fuller pages.
    const aid = Number(p.aid);
    if (p.aid != null && TRACKED_AIDS.has(aid)) redirect(tab === "overview" ? `/${tagOfAid(aid)}` : `/${tagOfAid(aid)}/${tab}`);
    notFound();
  }
  await connection(); // read the database at request time, not at build time
  const tracked = alliance.kind === "tracked";
  const [d, summaries, lastRun, sp] = await Promise.all([
    loadDashboard(alliance),
    tracked ? getAllianceSummaries() : null,
    tracked ? readLastRun("snapshot") : null,
    searchParams ?? Promise.resolve({}),
  ]);

  const switcher = summaries && alliance.kind === "tracked" && (
    <AllianceSwitcher alliances={summaries} current={alliance.tag} base={tab === "overview" ? undefined : tab} />
  );
  // Other kingdoms' alliances (neighbours, a KvK opponent) lead back to their kingdom's page.
  const back = tracked ? undefined : d && d.kid !== KID
    ? { href: `/kingdoms/${d.kid}`, label: `Kingdom #${d.kid}` } : { href: "/kingdom", label: "Kingdom" };
  const failed = lastRun && !lastRun.ok && (
    <Problem><strong>Last snapshot attempt failed</strong> ({when(lastRun.at)}): {lastRun.message}</Problem>
  );

  if (!d) {
    return (
      <>
        {switcher}
        {failed}
        {back && <PageHeader title="Alliance" back={back} />}
        <Empty card>
          {alliance.kind === "tracked"
            ? <>No snapshots of [{alliance.tag}] yet. Run <code className="font-mono text-[12.5px]">npm run snapshot</code> to take the first one.</>
            : <>No roster for this alliance yet. The top {WATCH_TOP} alliances by power are checked every hour, and
              the rest of the top {CENSUS_TOP} once a day.</>}
        </Empty>
      </>
    );
  }

  const tabs = tabsFor(alliance, d.cadence, d.profiled);
  if (!tabs.includes(tab)) redirect(refBase(alliance));
  const others = d.aliases.slice(0, -1).filter((a) => a.abbr !== d.abbr || a.name !== d.name);
  const label = alliance.kind === "tracked" ? `[${alliance.tag}]` : `[${d.abbr ?? "?"}]`;
  const body = { alliance, d, sp } satisfies TabProps;

  return (
    <>
      {switcher}
      <PageHeader
        back={back}
        title={alliance.kind === "tracked"
          ? <><Tag>{alliance.tag}</Tag> {d.name}</>
          : <><span className="font-mono text-[0.8em] font-semibold">[{d.abbr ?? "?"}]</span> {d.name}</>}
        sub={<>
          {alliance.kind === "tracked" && d.abbr && d.abbr !== alliance.tag && <>In game now as <span className="text-foreground">[{d.abbr}]</span> · </>}
          Kingdom #{d.kid} · updated {when(d.takenAt)} · {d.series.length} day{d.series.length === 1 ? "" : "s"} of history
          {others.length > 0 && (
            <span className="mt-0.5 block">
              Also seen as {[...new Set([...others].reverse().map((a) => `[${a.abbr ?? "?"}] ${a.name ?? ""}`.trim()))].join(", ")}
            </span>
          )}
        </>}
      />
      <AllianceTabs alliance={alliance} current={tab} tabs={tabs} label={label} />

      {failed}
      {tracked && d.ageHours > 30 && (
        <Problem>
          <strong>No new snapshot for {Math.floor(d.ageHours / 24)}d {Math.round(d.ageHours % 24)}h.</strong>{" "}
          The scheduled snapshot job may not be running.
        </Problem>
      )}

      {tab === "overview" && <OverviewTab {...body} />}
      {tab === "members" && <MembersTab {...body} />}
      {tab === "growth" && <GrowthTab {...body} />}
      {tab === "activity" && <ActivityTab {...body} />}
      {tab === "changes" && <ChangesTab {...body} />}
      {tab === "readiness" && <ReadinessTab {...body} />}
      {tab === "participation" && alliance.kind === "tracked" && <ParticipationTab {...body} />}
      {tab === "bear" && alliance.kind === "tracked" && <BearTab {...body} />}
    </>
  );
}

