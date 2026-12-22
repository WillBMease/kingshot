import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getCensusAlliances, getKingdom, type CensusAlliance, type KingdomAlliance } from "@/lib/kingdom";
import { CENSUS_TOP, HOME, WATCH_TOP } from "@/lib/config";
import { TrendingUp, Trophy } from "lucide-react";
import { fmt, pct, when } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Delta, RankMove } from "@/components/Delta";
import { Sparkline, sharedDomain } from "@/components/Sparkline";
import { PowerRace, type RaceSeries } from "@/components/charts";
import { Empty, Note, PageHeader, Placeholder, Section, Stat, StatGrid } from "@/components/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";
import { KingdomCompare } from "@/components/KingdomCompare";
import { CombatCompare } from "@/components/CombatCompare";

export const metadata: Metadata = { title: "Kingdom" };


export default function KingdomPage() {
  return (
    <Suspense fallback={<Placeholder className="h-[400px]" />}>
      <Body />
    </Suspense>
  );
}

function Name({ a }: { a: KingdomAlliance }) {
  const label = (
    <span className="block max-w-[9.5rem] truncate sm:max-w-[16rem] lg:max-w-none">
      <span className="font-mono text-xs font-semibold">[{a.abbr}]</span> {a.name}
    </span>
  );
  // Ours open their full dashboard; every other alliance we hold rosters for (hourly for the top
  // WATCH_TOP, daily down to CENSUS_TOP) its own page.
  const href = a.tracked ? `/${a.abbr}` : a.rank != null && a.rank <= CENSUS_TOP ? `/kingdom/${a.aid}` : null;
  return href ? <Link href={href} className="hover:underline hover:underline-offset-2">{label}</Link> : label;
}

async function Body() {
  await connection();
  const [k, more] = await Promise.all([getKingdom(), getCensusAlliances(30)]);
  if (!k) return <Empty card>No kingdom board data yet. It&apos;s stored with each daily snapshot.</Empty>;

  const home = k.alliances.find((a) => a.home);
  const above = home?.rank ? k.alliances.find((a) => a.rank === home.rank! - 1) : undefined;
  const below = home?.rank ? k.alliances.find((a) => a.rank === home.rank! + 1) : undefined;
  const fastest = k.alliances.filter((a) => a.pct7 != null && (a.power ?? 0) > 0).sort((a, b) => b.pct7! - a.pct7!).slice(0, 3);
  // ours first (brand colour), then the strongest others, up to five lines
  const race: RaceSeries[] = [
    ...k.alliances.filter((a) => a.home),
    ...k.alliances.filter((a) => !a.home).slice(0, 4),
  ].map((a) => ({ key: `a${a.aid}`, label: `[${a.abbr}]`, home: a.home, points: a.series }));
  const domain = sharedDomain(k.alliances.map((a) => a.series));
  const top10 = k.alliances.slice(0, 10).reduce((n, a) => n + (a.power ?? 0), 0);

  const kpis: [string, string, ReactNode][] = [
    [`[${HOME.tag}] rank`, home?.rank ? `#${home.rank}` : "–",
      home ? <>{pct(home.share ?? 0)} of top-30 power{home.rankWas && home.rankWas !== home.rank ? ` · was #${home.rankWas}` : ""}</> : "not in the top 30"],
    [above ? `Gap to #${above.rank} [${above.abbr}]` : below ? `Lead over #${below.rank}` : "Gap",
      above ? fmt(above.vsHome) : below ? fmt(-(below.vsHome ?? 0)) : "–",
      above ? "behind" : below ? <>ahead of [{below.abbr}]</> : ""],
    ["Top 30 combined", fmt(k.total), k.total7 != null ? <>7d <Delta value={k.total - k.total7} /></> : "no 7d baseline yet"],
    ["Top 10 share", pct(k.total ? (top10 / k.total) * 100 : 0), "of the top-30 power"],
  ];

  return (
    <>
      <PageHeader
        title={<>Kingdom #{k.kid}</>}
        sub={<>Top 30 alliances by power · as of {when(k.takenAt)} · {k.days} day{k.days === 1 ? "" : "s"} of history ·{" "}
          <Link href="#neighbours" className="text-foreground hover:underline hover:underline-offset-2">vs neighbouring kingdoms</Link></>}
        actions={<>
          <Button variant="outline" size="sm" asChild><Link href="/kingdom/leaderboards"><Trophy />Leaderboards</Link></Button>
          <Button variant="outline" size="sm" asChild><Link href="/kingdoms"><TrendingUp />Strength for our age</Link></Button>
        </>}
      />

      <StatGrid cols={4}>
        {kpis.map(([label, value, foot]) => <Stat key={label} label={label} value={value} foot={foot} />)}
      </StatGrid>

      {fastest.length > 0 && (
        <Note>
          Growing fastest over 7 days:{" "}
          {fastest.map((a, i) => <span key={a.aid}>{i > 0 && ", "}<strong>[{a.abbr}]</strong> {a.pct7! >= 0 ? "+" : ""}{a.pct7!.toFixed(1)}%</span>)}.
          {k.days < 7 && <> With {k.days} day{k.days === 1 ? "" : "s"} of history, 7d compares against the earliest snapshot.</>}
        </Note>
      )}

      <Section title="Power race" description={<>[{HOME.tag}] and the top alliances by power, day by day. Tap or hover for each day&apos;s numbers.</>}>
        <PowerRace series={race} />
      </Section>

      <Section
        flush
        title="Alliances"
        description={<>Trend lines share one scale, so steeper means faster growth. &quot;vs [{HOME.tag}]&quot; is the power gap to us.</>}
      >
        <ShowMore rows={k.alliances.length} noun="alliances" wide={15}>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, "sticky left-0 z-10 bg-card")}><span className="inline-block w-9 pr-2 text-right">#</span>Alliance</TableHead>
                <TableHead className={cn(TH, "text-right")}>Power</TableHead>
                <TableHead className={cn(TH, "hidden text-right md:table-cell")}>1d</TableHead>
                <TableHead className={cn(TH, "pr-4 text-right md:pr-2")}>7d</TableHead>
                <TableHead className={cn(TH, "hidden text-right lg:table-cell")}>7d %</TableHead>
                <TableHead className={cn(TH, "hidden text-right lg:table-cell")}>Share</TableHead>
                <TableHead className={cn(TH, "hidden text-right md:table-cell")}>vs [{HOME.tag}]</TableHead>
                <TableHead className={cn(TH, "hidden md:table-cell")}>Trend</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {k.alliances.map((a) => {
                const bg = a.home ? "bg-brand-soft hover:bg-brand-soft" : a.tracked ? "bg-well hover:bg-well" : "";
                return (
                  <TableRow key={a.aid} className={cn("border-grid", bg)}>
                    <TableCell className={cn("sticky left-0 z-10 font-medium", a.home ? "bg-brand-soft" : a.tracked ? "bg-well" : "bg-card")}>
                      <div className="flex max-w-44 items-center sm:max-w-none">
                        <span className="w-9 flex-none pr-2 text-right font-mono text-xs whitespace-nowrap text-muted-foreground">
                          <RankMove now={a.rank} was={a.rankWas} /> {a.rank}
                        </span>
                        <span className="min-w-0 truncate"><Name a={a} /></span>
                      </div>
                    </TableCell>
                    <TableCell className={NUM}>{fmt(a.power)}</TableCell>
                    <TableCell className={cn(NUM, "hidden md:table-cell")}><Delta value={a.d1} /></TableCell>
                    <TableCell className={cn(NUM, "pr-4 md:pr-2")}><Delta value={a.d7} /></TableCell>
                    <TableCell className={cn(NUM, "hidden lg:table-cell")}>
                      {a.pct7 == null
                        ? <span className="text-muted-foreground">–</span>
                        : <span className={a.pct7 > 0 ? "text-good" : a.pct7 < 0 ? "text-bad" : "text-muted-foreground"}>{a.pct7 > 0 ? "+" : ""}{a.pct7.toFixed(1)}%</span>}
                    </TableCell>
                    <TableCell className={cn(NUM, "hidden lg:table-cell")}>{a.share == null ? "–" : pct(a.share)}</TableCell>
                    <TableCell className={cn(NUM, "hidden md:table-cell")}>{a.home ? <span className="text-muted-foreground">us</span> : <Delta value={a.vsHome} />}</TableCell>
                    <TableCell className="hidden md:table-cell"><Sparkline points={a.series} domain={domain} /></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </ShowMore>
      </Section>

      {more.length > 0 && (
        <Section
          flush
          title={`Ranks 31–${CENSUS_TOP}`}
          description={<>Rosters checked once a day (the top {WATCH_TOP} are checked hourly). Tap one for its members.</>}
        >
          <ShowMore rows={more.length} noun="alliances" wide={15}>
            <Table className={EDGE}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={cn(TH, "sticky left-0 z-10 bg-card")}><span className="inline-block w-9 pr-2 text-right">#</span>Alliance</TableHead>
                  <TableHead className={cn(TH, "text-right")}>Members</TableHead>
                  <TableHead className={cn(TH, "text-right")}>Power</TableHead>
                  <TableHead className={cn(TH, "pr-4 text-right md:pr-2")}>7d</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {more.map((a) => <CensusRow key={a.aid} a={a} />)}
              </TableBody>
            </Table>
          </ShowMore>
        </Section>
      )}

      <Suspense fallback={<Placeholder className="h-[480px]" />}><CombatCompare /></Suspense>

      <KingdomCompare id="neighbours" />
    </>
  );
}

function CensusRow({ a }: { a: CensusAlliance }) {
  return (
    <TableRow className="border-grid">
      <TableCell className="sticky left-0 z-10 bg-card font-medium">
        <div className="flex max-w-44 items-center sm:max-w-none">
          <span className="w-9 flex-none pr-2 text-right font-mono text-xs text-muted-foreground">{a.rank ?? "–"}</span>
          <Link href={`/kingdom/${a.aid}`} className="block min-w-0 truncate hover:underline hover:underline-offset-2">
            <span className="font-mono text-xs font-semibold">[{a.abbr ?? "?"}]</span> {a.name}
          </Link>
        </div>
      </TableCell>
      <TableCell className={NUM}>{a.members ?? "–"}</TableCell>
      <TableCell className={NUM}>{fmt(a.power)}</TableCell>
      <TableCell className={cn(NUM, "pr-4 md:pr-2")}><Delta value={a.d7} /></TableCell>
    </TableRow>
  );
}
