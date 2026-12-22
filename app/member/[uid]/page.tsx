import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ChevronLeft, Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getMemberHistory } from "@/lib/stats";
import { getMemberProfile } from "@/lib/readiness";
import { MemberProfileSections } from "@/components/MemberProfileSections";
import { fmt } from "@/lib/format";
import { NO_ALLIANCE } from "@/lib/config";
import { cn } from "@/lib/utils";
import { Delta } from "@/components/Delta";
import { TrendChart } from "@/components/TrendChart";
import { Avatar } from "@/components/Avatar";
import { getMemberActivity, listEvents } from "@/lib/events";
import { MemberActivity } from "@/components/MemberActivity";
import { Placeholder, Section, Stat, StatGrid, Tag } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";
import { PlayerTimeline } from "@/components/PlayerTimeline";
import { getTimeline } from "@/lib/timeline";
import { growthOf, kingdomRank } from "@/lib/growth";
import { GrowthSummary } from "@/components/GrowthSummary";
import { MemberPower } from "@/components/PowerBreakdown";
import { getMemberPower } from "@/lib/power";
import { getMemberBoards } from "@/lib/leaderboards";
import { MemberBoards } from "@/components/MemberBoards";


export default function MemberPage({ params }: PageProps<"/member/[uid]">) {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder /><Placeholder className="h-72" /></>}>
      <Member params={params} />
    </Suspense>
  );
}

async function Member({ params }: { params: PageProps<"/member/[uid]">["params"] }) {
  const { uid } = await params;
  await connection();
  const id = Number(uid);
  const [m, profile, activity, events, power] = await Promise.all([
    getMemberHistory(id), getMemberProfile(id),
    Number.isSafeInteger(id) ? getMemberActivity(id) : null, listEvents(), getMemberPower(id)]);
  if (!m) notFound();
  const [timeline, kRank, boards] = await Promise.all([getTimeline(id, m), kingdomRank(id), m.kingdom ? [] : getMemberBoards(id)]);
  const growth = growthOf(m, timeline);

  const pts = m.history.filter((h) => h.power != null);
  const firstPt = pts[0], lastPt = pts[pts.length - 1];
  const daysTracked = pts.length;
  const gain = firstPt && lastPt && firstPt !== lastPt ? lastPt.power! - firstPt.power! : null;
  const cur = m.current;
  const lastTag = [...m.history].reverse().find((h) => h.tag)?.tag ?? null;
  const tags = [...new Set(m.history.map((h) => h.tag).filter(Boolean))];
  const awayLabel = (w: string) => (w === NO_ALLIANCE ? "No alliance" : `[${w}]`);
  // A player of another kingdom (a neighbour or KvK opponent): our kingdom's map and event boards don't apply.
  const foreign = m.kingdom;

  const kpis: [string, React.ReactNode, React.ReactNode][] = [
    ["Power", fmt(cur?.power ?? lastPt?.power), <><Delta value={gain} /> over {daysTracked} day{daysTracked === 1 ? "" : "s"}</>],
    ["Alliance", m.currentTag ? <Tag>{m.currentTag}</Tag> : m.away ? awayLabel(m.away.where) : "–", cur
      ? (cur.alliance_rank != null ? `R${cur.alliance_rank}` : "rank unknown") + (tags.length > 1 ? ` · also tracked in ${tags.filter((t) => t !== m.currentTag).join(", ")}` : "")
      : lastTag ? `left [${lastTag}]${m.away ? `, seen ${m.away.date}` : ""}` : foreign ? <>in kingdom #{foreign}</> : "another top alliance"],
    foreign
      ? ["Kingdom", <Link key="k" href={`/kingdoms/${foreign}`} className="hover:underline">#{foreign}</Link>, "a neighbouring kingdom"]
      : m.allianceRankByPower
      ? ["Power position", `#${m.allianceRankByPower}`, `of ${m.allianceSize} in [${m.currentTag}]${kRank ? ` · #${kRank.rank.toLocaleString()} in the kingdom` : ""}`]
      : ["Power position", kRank ? `#${kRank.rank.toLocaleString()}` : "–", kRank ? `of ${kRank.of.toLocaleString()} cities on the map` : "not on the map"],
    ["Town Center", cur?.town_center_level ?? lastPt?.tc ?? "–", firstPt?.tc != null && lastPt?.tc != null && lastPt.tc > firstPt.tc ? `up from ${firstPt.tc}` : "no change tracked"],
    ["Kills", fmt(cur?.kills ?? lastPt?.kills), <><Delta value={firstPt?.kills != null && lastPt?.kills != null && firstPt !== lastPt ? lastPt.kills - firstPt.kills : null} /> tracked</>],
  ];

  // newest first, with day-over-day change; runs of days outside the alliance collapse into one row
  type Row = (typeof m.history)[number] & { dPower: number | null; until?: string };
  const rows: Row[] = [];
  m.history.forEach((h, i) => {
    const prev = m.history[i - 1];
    const last = rows[rows.length - 1];
    const blank = (x: typeof h) => !x.inAlliance && x.power == null;
    if (blank(h) && last && blank(last)) { last.until = h.date; return; }
    rows.push({ ...h, dPower: prev?.power != null && h.power != null ? h.power - prev.power : null });
  });
  rows.reverse();

  const homeTag = m.currentTag ?? lastTag;
  const back = homeTag ? { href: `/${homeTag}`, label: `[${homeTag}] members` }
    : m.away?.aid ? { href: `/kingdom/${m.away.aid}`, label: `${awayLabel(m.away.where)} members` }
    : { href: "/kingdom", label: "Kingdom" };

  return (
    <>
      <header className="mb-4 sm:mb-5">
        <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-3.5" />{back.label}
        </Link>
        <div className="flex items-center gap-3 sm:gap-4">
          <Avatar src={m.avatar} name={m.name} size={56} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-2xl leading-tight tracking-wide sm:text-[28px]">{m.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              {m.currentTag && <Tag className="font-semibold">{m.currentTag}</Tag>}
              <span>Governor ID <span className="font-mono">{m.gid ?? "unknown"}</span></span>
              {m.names.length > 1 && (
                <span>Also known as {[...new Set(m.names.map((n) => n.name).reverse())].filter((n) => n !== m.name).join(", ")}</span>
              )}
              {!cur && (foreign
                ? <Badge variant="info" asChild><Link href={`/kingdoms/${foreign}`}>Kingdom #{foreign}</Link></Badge>
                : <Badge variant="muted">{m.away ? `Away · ${awayLabel(m.away.where)}` : "Not in a tracked alliance"}</Badge>)}
            </p>
          </div>
          <Button variant="outline" size="sm" asChild className="self-start">
            <Link href={`/compare?ids=${m.uid}`}><Columns3 />Compare</Link>
          </Button>
        </div>
      </header>

      <StatGrid>
        {kpis.map(([label, value, foot]) => <Stat key={label} label={label} value={value} foot={foot} />)}
      </StatGrid>

      <Section title="Power history">
        <TrendChart
          label={`${m.name} power by day`}
          emptyText="The trend line appears after the second daily snapshot."
          points={pts.map((h) => ({
            date: h.date, value: h.power!,
            note: [h.tag ? `[${h.tag}]` : h.outside ? awayLabel(h.outside) : null, h.tc != null ? `TC${h.tc}` : null].filter(Boolean).join(" · ") || undefined,
          }))}
        />
      </Section>

      <GrowthSummary g={growth} />

      <MemberPower v={power} expected={!!cur} />

      <MemberBoards boards={boards} />

      <PlayerTimeline events={timeline} since={m.history[0]?.date ?? null} />

      {activity && (!foreign || activity.kvk.length > 0) && <MemberActivity a={activity} eventCount={events.length} />}

      {profile
        ? <MemberProfileSections p={profile} />
        : (
          <Section title="Heroes & gear">
            <p className="text-muted-foreground">
              {foreign
                ? <>Full profiles (heroes, gear, charms) are collected for our kingdom&apos;s top alliances and, once there&apos;s a matchup, our KvK opponent&apos;s. Kingdom #{foreign} only has daily rosters.</>
                : <>No full profile captured for this member yet. It&apos;s collected with each daily snapshot.</>}
            </p>
          </Section>
        )}

      <Section title="Daily log" flush>
        <ShowMore rows={rows.length} noun="days" wide={15}>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow>
                <TableHead className={TH}>Date</TableHead>
                <TableHead className={cn(TH, "hidden sm:table-cell")}>Alliance</TableHead>
                <TableHead className={cn(TH, "text-right")}>Power</TableHead>
                <TableHead className={cn(TH, "pr-4 text-right md:pr-2")}>Change</TableHead>
                <TableHead className={cn(TH, "hidden text-right md:table-cell")}>TC</TableHead>
                <TableHead className={cn(TH, "hidden text-right md:table-cell")}>Kills</TableHead>
                <TableHead className={cn(TH, "hidden md:table-cell")}>Rank</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((h) => (
                <TableRow key={h.date}>
                  <TableCell className="font-mono tabular-nums">{h.until ? `${h.date} – ${h.until}` : h.date}</TableCell>
                  {h.inAlliance || h.power != null ? <>
                    <TableCell className="hidden sm:table-cell">
                      {h.tag
                        ? <Link href={`/${h.tag}`} className="font-mono text-xs font-semibold hover:underline hover:underline-offset-2">[{h.tag}]</Link>
                        : h.aid && h.outside && h.outside !== NO_ALLIANCE
                          ? <Badge variant="muted" asChild><Link href={`/kingdom/${h.aid}`}>{awayLabel(h.outside)}</Link></Badge>
                          : <Badge variant="muted">{awayLabel(h.outside ?? NO_ALLIANCE)}</Badge>}
                    </TableCell>
                    <TableCell className={NUM}>{fmt(h.power)}</TableCell>
                    <TableCell className={cn(NUM, "pr-4 md:pr-2")}><Delta value={h.dPower} /></TableCell>
                    <TableCell className={cn(NUM, "hidden md:table-cell")}>{h.tc ?? "–"}</TableCell>
                    <TableCell className={cn(NUM, "hidden md:table-cell")}>{fmt(h.kills)}</TableCell>
                    <TableCell className="hidden font-mono text-xs font-semibold md:table-cell">{h.rank != null ? `R${h.rank}` : "–"}</TableCell>
                  </> : <TableCell colSpan={6}><Badge variant="muted">Away, not looked up</Badge></TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ShowMore>
      </Section>
    </>
  );
}
