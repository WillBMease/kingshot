// A neighbouring kingdom (likely KvK opponent): its stats next to ours, power over time, and its top
// 100 alliances and players. Alliances and players we hold rosters for link to their own pages.
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import { HOME, KID, NEIGHBOR_ALLIANCES } from "@/lib/config";
import { getKingdomDetail, type KingdomBoardAlliance, type KingdomBoardPlayer } from "@/lib/neighbors";
import { avatarSrc, fmt, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Avatar, MemberLink } from "@/components/Avatar";
import { PowerRace } from "@/components/charts";
import { Columns, PageHeader, Placeholder, Section, Stat, StatGrid } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";
import { growth7 } from "@/components/KingdomCompare";
import { getKingdomAge, type KingdomAge } from "@/lib/kingdomAge";
import { shortDay } from "@/lib/days";
import { AgeChart } from "@/components/AgeChart";
import { MeasureTable, StrengthBadge, vsTypical } from "@/components/KingdomStrength";

export async function generateMetadata({ params }: PageProps<"/kingdoms/[kid]">): Promise<Metadata> {
  return { title: `Kingdom #${(await params).kid}` };
}

export default function KingdomDetailPage({ params }: PageProps<"/kingdoms/[kid]">) {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="h-[400px]" /></>}>
      <Body params={params} />
    </Suspense>
  );
}

function AllianceTable({ rows }: { rows: KingdomBoardAlliance[] }) {
  return (
    <ShowMore rows={rows.length} noun="alliances" wide={25}>
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(TH, "w-10 text-right")}>#</TableHead>
            <TableHead className={TH}>Alliance</TableHead>
            <TableHead className={cn(TH, "text-right")}>Power</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((a) => {
            const label = <><span className="font-mono text-xs font-semibold">[{a.abbr ?? "?"}]</span> {a.name}</>;
            return (
              <TableRow key={a.rank} className="border-grid">
                <TableCell className={NUM}>{a.rank}</TableCell>
                <TableCell className="max-w-[13rem] sm:max-w-none">
                  <span className="block truncate">
                    {a.hasRoster && a.aid != null
                      ? <Link href={`/kingdom/${a.aid}`} className="hover:underline hover:underline-offset-2">{label}</Link>
                      : label}
                  </span>
                </TableCell>
                <TableCell className={NUM}>{fmt(a.power)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </ShowMore>
  );
}

function PlayerTable({ rows }: { rows: KingdomBoardPlayer[] }) {
  return (
    <ShowMore rows={rows.length} noun="players" wide={25}>
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(TH, "w-10 text-right")}>#</TableHead>
            <TableHead className={TH}>Player</TableHead>
            <TableHead className={cn(TH, "text-right")}>Power</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.rank} className="border-grid">
              <TableCell className={NUM}>{p.rank}</TableCell>
              <TableCell className="max-w-[13rem] sm:max-w-none">
                {p.known && p.uid != null
                  ? <MemberLink uid={p.uid} name={p.name ?? String(p.uid)} avatar={avatarSrc(p.avatar)} size={24} sub={p.abbr ? `[${p.abbr}]` : undefined} />
                  : (
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Avatar src={null} name={p.name ?? "?"} size={24} />
                      <span className="block truncate">{p.name ?? p.uid}</span>
                    </span>
                  )}
              </TableCell>
              <TableCell className={NUM}>{fmt(p.power)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ShowMore>
  );
}

function ForItsAge({ a }: { a: KingdomAge }) {
  const kid = a.me.kid;
  return (
    <>
      <Section flush title={<>Strength for its age <span className="ml-1 align-middle font-sans"><StrengthBadge score={a.me.score} plain /></span></>}
        description={<>Each kingdom against others as old as it is ({Math.floor(a.me.age)} days for #{kid}{a.us ? `, ${Math.floor(a.us.age)} for us` : ""}). Bold measures make up the rating.</>}>
        <MeasureTable k={a.me} name={`#${kid}`} them={a.us} themName="Us" />
      </Section>
      <Section title="Path by age" description="Both kingdoms against the typical one, lined up by age instead of by date.">
        <AgeChart curves={a.curves} names={{ [KID]: `#${KID} (us)`, [kid]: `#${kid}` }} />
      </Section>
    </>
  );
}

async function Body({ params }: { params: PageProps<"/kingdoms/[kid]">["params"] }) {
  const kid = Number((await params).kid);
  if (kid === KID) redirect("/kingdom");
  await connection();
  const [d, a] = await Promise.all([getKingdomDetail(kid), getKingdomAge(kid)]);
  if (!d) {
    // Outside the neighbours we follow closely: its strength for its age is all we have.
    if (!a) notFound();
    return (
      <>
        <PageHeader back={{ href: "/kingdoms", label: "Kingdoms by age" }} title={<>Kingdom #{kid}</>}
          sub={<>Opened {a.me.openedOn} ({Math.floor(a.me.age)} days old) · as of {shortDay(a.me.day)}{a.season != null && a.opponent != null && <> · KvK season {a.season} vs <Link href={`/kingdoms/${a.opponent}`} className="text-foreground hover:underline">#{a.opponent}</Link></>}</>} />
        <StatGrid cols={3}>
          <Stat label="Top 100 players" value={fmt(a.me.by.top_players?.value)} foot={<>{vsTypical(a.me.by.top_players?.ratio)} vs typical</>} />
          <Stat label="Top 100 alliances" value={fmt(a.me.by.top_alliances?.value)} foot={<>{vsTypical(a.me.by.top_alliances?.ratio)} vs typical</>} />
          <Stat label="Rating" value={a.me.score != null ? Math.round(a.me.score) : "–"} foot="of 100, 50 is typical for its age" />
        </StatGrid>
        <ForItsAge a={a} />
      </>
    );
  }
  const { me, us } = d;
  // Neutral, not green/red: a stronger kingdom isn't good or bad news on its own.
  const vs = (a: number | null, b: number | null | undefined) =>
    a != null && b != null ? `${a >= b ? "+" : "−"}${fmt(Math.abs(a - b))} vs us` : "–";
  const g = growth7(me), gUs = us ? growth7(us) : null;

  return (
    <>
      <PageHeader
        back={{ href: "/kingdom#neighbours", label: "Kingdom" }}
        title={<>Kingdom #{kid}</>}
        sub={<>
          {me.openedOn ? <>Opened {me.openedOn} ({me.ageDays} days old{us?.ageDays != null ? `; we're ${us.ageDays}` : ""})</> : "Opening date unknown"}
          {" · "}{me.kvk ? <>In KvK season {me.kvk.season}{me.kvk.opponent ? <> vs <Link href={`/kingdoms/${me.kvk.opponent}`} className="text-foreground hover:underline">#{me.kvk.opponent}</Link></> : " (bye)"}</> : "Not in KvK yet"}
          {" · "}as of {me.day}
        </>}
      />

      <StatGrid cols={4}>
        <Stat label="Kingdom power" value={fmt(me.power)} foot={<>#{d.rank.power} of {d.rank.of} neighbours · {vs(me.power, us?.power)}</>} />
        <Stat label="Top 10 players" value={fmt(me.top10)} foot={<>#{d.rank.top10} of {d.rank.of} · {vs(me.top10, us?.top10)}</>} />
        <Stat label="Active players" value={fmt(me.active7)} foot={<>last 7 days · {vs(me.active7, us?.active7)}</>} />
        <Stat label="7-day growth" value={g != null ? `+${pct(g)}` : "–"} foot={gUs != null ? <>us: +{pct(gUs)}</> : "–"} />
      </StatGrid>

      <Section title={<>#{kid} vs [{HOME.tag}]&apos;s kingdom</>} description="Total kingdom power, day by day.">
        <PowerRace
          what="Kingdom power"
          empty="The chart appears after the second day of tracking this kingdom."
          series={[
            { key: "us", label: `#${KID} (us)`, home: true, points: d.usSeries },
            { key: "them", label: `#${kid}`, points: d.series },
          ]}
        />
      </Section>

      {a && <ForItsAge a={a} />}

      <Columns>
        <Section flush className="self-start" title="Top alliances" description={<>By power. The top {NEIGHBOR_ALLIANCES} have daily rosters: open one for its members.</>}>
          <AllianceTable rows={d.alliances} />
        </Section>
        <Section flush className="self-start" title="Top players" description={<>By power. Players in those alliances open their own page.</>}>
          <PlayerTable rows={d.players} />
        </Section>
      </Columns>
      {d.alliances.some((a) => a.hasRoster) || <p className="text-muted-foreground"><Badge variant="muted">note</Badge> Alliance rosters for this kingdom are collected with the next daily snapshot.</p>}
    </>
  );
}
