import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getKvk, type KvkRankRow } from "@/lib/events";
import { KID } from "@/lib/config";
import { readLastRun } from "@/lib/lastRun";
import { fmt, when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Avatar, MemberLink } from "@/components/Avatar";
import { Delta } from "@/components/Delta";
import { Columns, Empty, PageHeader, Placeholder, Problem, Section } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";
import { NeighborsSection } from "@/components/KvkNeighbors";
import { EnemiesSection } from "@/components/KvkEnemies";
import { Insights } from "@/components/Insights";
import { LiveNote } from "@/components/KvkPrep";
import { PaceSection } from "@/components/KvkPace";
import { KvkTabs } from "@/components/KvkTabs";
import { getKingdomAge } from "@/lib/kingdomAge";
import { matchupInsights } from "@/lib/kvkInsights";
import { getMatchup } from "@/lib/kvkMatchup";
import { getLive, getOutlook } from "@/lib/kvkOutlook";
import { Button } from "@/components/ui/button";
import { isOfficer, officerSetUp } from "@/lib/officer";

export const metadata: Metadata = { title: "KvK" };


export default function KvkPage({ searchParams }: PageProps<"/kvk">) {
  return (
    <Suspense fallback={<Placeholder className="h-[400px]" />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}

function RankTable({ rows, players }: { rows: KvkRankRow[]; players: boolean }) {
  return (
    <ShowMore rows={rows.length} noun={players ? "players" : "alliances"}>
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(TH, "w-10 text-right")}>#</TableHead>
            <TableHead className={cn(TH, "sticky left-0 z-10 bg-card")}>{players ? "Player" : "Alliance"}</TableHead>
            <TableHead className={TH}>Kingdom</TableHead>
            <TableHead className={cn(TH, "text-right", players && "pr-4 md:pr-2")}>Prep points</TableHead>
            {players && <TableHead className={cn(TH, "hidden text-right md:table-cell")}>Power</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.entity} className={cn("border-grid", r.tracked && "bg-brand-soft hover:bg-brand-soft")}>
              <TableCell className={NUM}>{r.rank ?? r.pairRank ?? "–"}</TableCell>
              <TableCell className={cn("sticky left-0 z-10 max-w-[11rem] sm:max-w-[16rem]", r.tracked ? "bg-brand-soft" : "bg-card")}>
                {players ? (
                  r.tracked
                    ? <MemberLink uid={r.entity} name={r.name} avatar={r.avatar} size={24} sub={r.abbr ? `[${r.abbr}]` : undefined} />
                    : (
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Avatar src={r.avatar} name={r.name} size={24} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{r.name}</span>
                          {r.abbr && <span className="block truncate font-mono text-[11px] text-muted-foreground">[{r.abbr}]</span>}
                        </span>
                      </span>
                    )
                ) : (
                  <span className="block truncate"><span className="font-mono text-xs font-semibold">[{r.abbr}]</span> {r.name}</span>
                )}
              </TableCell>
              <TableCell>
                <Badge variant={r.ours ? "info" : "muted"}>{r.ours ? "● Us" : `#${r.kid ?? "?"}`}</Badge>
              </TableCell>
              <TableCell className={cn(NUM, players && "pr-4 md:pr-2")}>{fmt(r.score)}</TableCell>
              {players && <TableCell className={cn(NUM, "hidden md:table-cell")}>{fmt(r.power)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ShowMore>
  );
}

/** The plan is only for officers, so opponents can't read it here. */
async function PlanButton() {
  if (!officerSetUp()) return null;
  return (await isOfficer())
    ? <Button asChild className="h-10 px-4"><Link href="/kvk/plan">KvK plan</Link></Button>
    : <Button asChild variant="outline" className="h-10 px-4"><Link href={`/login?next=${encodeURIComponent("/kvk/plan")}`} prefetch={false}>Officers: KvK plan</Link></Button>;
}

/** Where we stand and the main findings, with the full comparison one tab away. */
async function Summary({ opponent }: { opponent: number }) {
  const [m, outlook, age, live] = await Promise.all([getMatchup(opponent), getOutlook(opponent), getKingdomAge(opponent), getLive()]);
  const items = matchupInsights(opponent, m, live ? null : outlook, age); // real scores replace the odds from strength
  return (
    <>
      {live && <LiveNote live={live} opponent={opponent} />}
      {items.length > 0 && (
        <Section title={<>Us against #{opponent}</>} action={<Link href="/kvk/matchup" className="text-[13px] text-muted-foreground hover:text-foreground">Full comparison</Link>}>
          <Insights items={items.map((i) => ({ ...i, members: undefined }))} />
        </Section>
      )}
    </>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/kvk">["searchParams"] }) {
  await connection();
  const now = new Date().getTime();
  const [k, lastRun, sp] = await Promise.all([getKvk(), readLastRun("kvk"), searchParams]);

  if (!k) {
    return (
      <>
        <PageHeader title="KvK" actions={<PlanButton />} />
        <KvkTabs current="/kvk" />
        {lastRun && !lastRun.ok && <Problem><strong>Last KvK check failed:</strong> {lastRun.message}</Problem>}
        <Section title={<>Kingdom #{KID} isn&apos;t in a KvK yet</>}>
          <p>
            Our kingdom isn&apos;t in the current KvK season. This page fills in on its own once a matchup is announced,
            and from then on the opponent&apos;s top alliances get full daily rosters (heroes, gear, charms).
          </p>
          {lastRun?.ok && <p className="mt-2 text-muted-foreground">Last checked {when(lastRun.at)}.</p>}
        </Section>
        <EnemiesSection opponent={null} />
        <NeighborsSection />
      </>
    );
  }

  const phase = typeof sp.phase === "string" && k.players.has(sp.phase) ? sp.phase : k.phases.at(-1)?.phase ?? "overall";
  const players = k.players.get(phase) ?? [];
  const alliances = k.alliances.get(phase) ?? [];
  const phaseLabel = k.phases.find((p) => p.phase === phase)?.label ?? "Overall";
  const ourPlayers = players.filter((r) => r.ours).length;
  const lead = k.score != null && k.opponentScore != null ? k.score - k.opponentScore : null;

  return (
    <>
      <PageHeader
        title={<>KvK season {k.season}</>}
        sub={<>{k.bye ? "Bye this season" : `vs kingdom #${k.opponent ?? "?"}`} · stage {k.stage ?? "–"} · updated {when(k.updatedAt)}</>}
        actions={<PlanButton />}
      />
      <KvkTabs current="/kvk" />
      {lastRun && !lastRun.ok && <Problem><strong>Last KvK check failed:</strong> {lastRun.message}</Problem>}

      {!k.bye && (
        <Section flush>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 text-center sm:gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase sm:text-xs">#{KID} (us)</div>
              <div className="font-mono text-xl font-semibold sm:text-[26px]">{fmt(k.score)}</div>
            </div>
            <div className="font-display text-base font-bold text-brand sm:text-lg">vs</div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase sm:text-xs">#{k.opponent ?? "?"}</div>
              <div className="font-mono text-xl font-semibold sm:text-[26px]">{fmt(k.opponentScore)}</div>
            </div>
          </div>
          <p className="mt-2 px-4 text-center text-muted-foreground">{lead != null && <>Lead: <Delta value={lead} /></>}</p>
          {k.days.length > 0 && (
            <Table className={cn(EDGE, "mt-2")}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={TH}>Prep day</TableHead>
                  <TableHead className={cn(TH, "hidden sm:table-cell")}>Status</TableHead>
                  <TableHead className={cn(TH, "text-right")}>Us</TableHead>
                  <TableHead className={cn(TH, "text-right")}>#{k.opponent}</TableHead>
                  <TableHead className={cn(TH, "text-right")}>Margin</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {k.days.map((d) => (
                  <TableRow key={d.day} className="border-grid">
                    <TableCell>
                      Day {d.name}
                      <span className="block text-[11px] text-muted-foreground sm:hidden">{d.status ?? "–"}</span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{d.status ?? "–"}</TableCell>
                    <TableCell className={NUM}>{fmt(d.ours)}</TableCell>
                    <TableCell className={NUM}>{fmt(d.theirs)}</TableCell>
                    <TableCell className={NUM}><Delta value={d.ours != null && d.theirs != null ? d.ours - d.theirs : null} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      )}

      {!k.bye && k.opponent != null && <Suspense fallback={<Placeholder className="h-64" />}><PaceSection k={k} opponent={k.opponent} now={now} /></Suspense>}
      {!k.bye && k.opponent != null && <Suspense fallback={<Placeholder className="h-64" />}><Summary opponent={k.opponent} /></Suspense>}

      {!players.length && !alliances.length ? (
        <Section title="Prep points"><Empty>No prep points yet. The boards fill in hourly once the preparation days start.</Empty></Section>
      ) : <>
      <nav aria-label="Prep phase" className="-mx-3 mb-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {k.phases.map((p) => {
          const active = p.phase === phase;
          return (
            <Link
              key={p.phase}
              href={`/kvk?phase=${p.phase}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1 rounded-full border bg-well px-3 text-[13px] font-medium whitespace-nowrap",
                active ? "border-info bg-info-soft text-info" : "hover:bg-muted",
              )}
            >
              {p.label}
              {p.phase !== "overall" && <span className={cn("font-mono text-xs", active ? "text-info/80" : "text-muted-foreground")}>{p.final ? "final" : "live"}</span>}
            </Link>
          );
        })}
      </nav>

      <Columns>
        <Section
          flush
          className="self-start"
          title={<>Player prep points · {phaseLabel}</>}
          description={<>{ourPlayers} of {players.length} players on this board are from #{KID}. Our tracked alliances are highlighted.</>}
        >
          <RankTable rows={players} players />
        </Section>
        <Section flush className="self-start" title={<>Alliance prep points · {phaseLabel}</>}>
          <RankTable rows={alliances} players={false} />
        </Section>
      </Columns>
      </>}
      <NeighborsSection opponent={k.bye ? null : k.opponent} />
    </>
  );
}
