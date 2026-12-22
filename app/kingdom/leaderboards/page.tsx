// Our kingdom's leaderboards with a week of movement: one board in full, then every board in a line each.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { ALLIANCES, HOME, KID } from "@/lib/config";
import { BOARDS, boardOf, GROUPS, isAllianceBoard, scoreLabel } from "@/lib/boards";
import { getBoardSummaries, getLeaderboard, type BoardSummary, type LeaderRow } from "@/lib/leaderboards";
import { avatarSrc, fmt, when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MemberLink } from "@/components/Avatar";
import { Delta } from "@/components/Delta";
import { Sparkline } from "@/components/Sparkline";
import { shortDay } from "@/lib/days";
import { Empty, Note, PageHeader, Placeholder, Section, Stat, StatGrid } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";

export const metadata: Metadata = { title: "Leaderboards" };

export default function LeaderboardsPage({ searchParams }: PageProps<"/kingdom/leaderboards">) {
  return (
    <>
      <PageHeader back={{ href: "/kingdom", label: "Kingdom" }} title="Leaderboards" sub={<>Kingdom #{KID}&apos;s top 100 on every board, with a week of movement</>} />
      <Suspense fallback={<><Placeholder className="h-24" /><Placeholder className="h-[480px]" /></>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const href = (board: string) => (board === "personal_power" ? "/kingdom/leaderboards" : `/kingdom/leaderboards?board=${board}`);
const show = (board: string, score: number | null) => scoreLabel(board, score) ?? fmt(score);

function BoardPicker({ current, have }: { current: string; have: Set<string> }) {
  return (
    <nav aria-label="Boards" className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-1.5">
      {GROUPS.map((g) => {
        const items = BOARDS.filter((b) => b.group === g && have.has(b.key));
        return items.length > 0 && (
          <div key={g} className="flex min-w-0 items-center gap-2">
            <span className="w-20 flex-none text-[11px] leading-tight font-semibold tracking-wider text-muted-foreground uppercase">{g}</span>
            <div className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] lg:flex-wrap [&::-webkit-scrollbar]:hidden">
              {items.map((b) => (
                <Link key={b.key} href={href(b.key)} scroll={false} aria-current={b.key === current ? "page" : undefined}
                  className={cn("flex-none rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground hover:text-foreground",
                    b.key === current && "border-info bg-info-soft text-info hover:text-info")}>
                  {b.label}
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function Move({ r, base }: { r: LeaderRow; base: boolean }) {
  if (r.isNew) return <Badge variant="info">new</Badge>;
  if (!base || r.was == null) return <span className="text-muted-foreground">–</span>;
  return <Delta value={r.was - r.rank} format={String} />;
}

async function Body({ searchParams }: { searchParams: PageProps<"/kingdom/leaderboards">["searchParams"] }) {
  const q = (await searchParams).board;
  await connection();
  const key = boardOf(typeof q === "string" ? q : null)?.key ?? "personal_power";
  const [d, all] = await Promise.all([getLeaderboard(key), getBoardSummaries()]);
  const have = new Set<string>(all.map((b) => b.board));
  const def = boardOf(key)!;
  if (!d) return <><BoardPicker current={key} have={have} /><Empty card>No history for this board yet. It&apos;s stored with each map pass and daily snapshot.</Empty></>;

  const alliance = isAllianceBoard(key), based = d.base != null;
  const sum = all.find((b) => b.board === key);
  const lead = d.rows[0];
  const climbers = d.rows.filter((r) => r.was != null && r.was > r.rank).sort((a, b) => (b.was! - b.rank) - (a.was! - a.rank));
  const gainers = d.rows.filter((r) => (r.gain7 ?? 0) > 0).sort((a, b) => b.gain7! - a.gain7!);
  const trial = def.group === "Ancient Trial";
  const gain = (n: number | null) => <Delta value={n} format={trial || key === "town_center" ? String : fmt} />;
  // Growth lines share a scale so slopes compare; ranks on stage-type boards barely move, so skip them there.
  const pcts = d.rows.flatMap((r) => { const k = r.points.filter((p) => p[1]); return k.length > 1 ? [(k.at(-1)![1]! / k[0][1]! - 1) * 100] : []; }).sort((a, b) => a - b);
  const domain: [number, number] = [Math.min(0, pcts[0] ?? 0), Math.max(1, pcts[Math.floor(pcts.length * 0.95)] ?? 1)];
  const spark = def.group === "Power" || def.group === "Fighting" || alliance;

  return (
    <>
      <BoardPicker current={key} have={have} />
      <StatGrid cols={4}>
        <Stat label="Leader" value={show(key, lead.score)} foot={<span className="block truncate">{lead.name ?? lead.id}</span>} />
        {alliance
          ? <Stat label={`[${HOME.tag}] rank`} value={d.rows.find((r) => r.id === HOME.aid) ? `#${d.rows.find((r) => r.id === HOME.aid)!.rank}` : "–"} foot={ALLIANCES.slice(1).map((a) => `[${a.tag}] #${d.rows.find((r) => r.id === a.aid)?.rank ?? "–"}`).join(" · ")} />
          : <Stat label={`[${HOME.tag}] in the top 100`} value={sum?.ours[0]?.n ?? 0} foot={sum?.ours.slice(1).map((o) => `[${o.tag}] ${o.n}`).join(" · ")} />}
        <Stat label="Biggest climb, 7 days" value={climbers[0] ? <>+{climbers[0].was! - climbers[0].rank} <span className="text-base font-normal text-muted-foreground">places</span></> : "–"} foot={<span className="block truncate">{climbers[0]?.name ?? (based ? "nobody moved up" : "needs a week of history")}</span>} />
        <Stat label="To make the top 100" value={show(key, sum?.cutoff ?? null)} foot={sum?.cutoff != null && sum.cutoffWas != null ? <>7d {gain(sum.cutoff - sum.cutoffWas)}</> : "–"} />
      </StatGrid>

      <Section flush title={def.label} description={<>As of {when(d.at)}.{" "}
        {based ? <>Changes are since {shortDay(d.base!)}.</> : <>Changes appear once there&apos;s about a week of history (since {shortDay(d.since)}).</>}
        {gainers[0] && !trial && <> Biggest gain: <strong className="text-foreground">{gainers[0].name}</strong>, +{fmt(gainers[0].gain7)}.</>}</>}>
        <ShowMore rows={d.rows.length} noun={alliance ? "alliances" : "players"} wide={25}>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, "w-10 text-right")}>#</TableHead>
                <TableHead className={TH}>{alliance ? "Alliance" : "Player"}</TableHead>
                <TableHead className={cn(TH, "text-right")}>{def.group === "Ancient Trial" ? "Stage" : "Score"}</TableHead>
                <TableHead className={cn(TH, "text-right")} title="Places gained or lost over about a week">Places</TableHead>
                <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>7d gain</TableHead>
                {spark && <TableHead className={cn(TH, "hidden md:table-cell")}>Trend</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.rows.map((r) => (
                <TableRow key={r.id} className={cn("border-grid", r.tag === HOME.tag ? "bg-brand-soft hover:bg-brand-soft" : r.tag && "bg-well hover:bg-well")}>
                  <TableCell className={NUM}>{r.rank}</TableCell>
                  <TableCell className="max-w-[10.5rem] sm:max-w-none">
                    {alliance
                      ? <Link href={r.tag ? `/${r.tag}` : `/kingdom/${r.id}`} className="block truncate hover:underline hover:underline-offset-2"><span className="font-mono text-xs font-semibold">[{r.abbr ?? "?"}]</span> {r.name}</Link>
                      : <MemberLink uid={r.id} name={r.name ?? String(r.id)} avatar={avatarSrc(r.avatar)} size={24} sub={r.abbr ? `[${r.abbr}]` : undefined} />}
                  </TableCell>
                  <TableCell className={NUM}>{show(key, r.score)}</TableCell>
                  <TableCell className={NUM}><Move r={r} base={based} /></TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}>{gain(r.gain7)}</TableCell>
                  {spark && <TableCell className="hidden md:table-cell"><Sparkline points={r.points} domain={domain} /></TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ShowMore>
      </Section>
      {d.dropped.length > 0 && (
        <Note>Dropped out since {shortDay(d.base!)}: {d.dropped.slice(0, 12).map((x, i) => (
          <span key={x.id}>{i > 0 && ", "}{alliance ? x.name : <Link href={`/member/${x.id}`} className="text-foreground hover:underline">{x.name ?? x.id}</Link>} (was #{x.was})</span>
        ))}{d.dropped.length > 12 && ` and ${d.dropped.length - 12} more`}.</Note>
      )}
      <AllBoards rows={all} />
    </>
  );
}

function AllBoards({ rows }: { rows: BoardSummary[] }) {
  return (
    <Section flush title="Every board" description={<>How many of the top 100 places our alliances hold, and the score it takes to get on.</>}>
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={TH}>Board</TableHead>
            {ALLIANCES.map((a) => <TableHead key={a.tag} className={cn(TH, "text-right")}>[{a.tag}]</TableHead>)}
            <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Our best</TableHead>
            <TableHead className={cn(TH, "hidden md:table-cell")}>Leader</TableHead>
            <TableHead className={cn(TH, "text-right")}>#100</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((b) => {
            const best = Math.min(...b.ours.map((o) => o.best ?? Infinity));
            const alliance = isAllianceBoard(b.board);
            return (
              <TableRow key={b.board} className="border-grid">
                <TableCell><Link href={href(b.board)} className="hover:underline hover:underline-offset-2">{boardOf(b.board)!.label}</Link></TableCell>
                {b.ours.map((o) => <TableCell key={o.tag} className={NUM}>{alliance ? (o.best ? `#${o.best}` : "–") : o.n}</TableCell>)}
                <TableCell className={cn(NUM, "hidden sm:table-cell")}>{Number.isFinite(best) ? `#${best}` : "–"}</TableCell>
                <TableCell className="hidden max-w-56 truncate md:table-cell">{b.leader ? <>{b.leader.name ?? b.leader.id} <span className="font-mono text-xs text-muted-foreground">{show(b.board, b.leader.score)}</span></> : "–"}</TableCell>
                <TableCell className={NUM}>{show(b.board, b.cutoff)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Section>
  );
}
