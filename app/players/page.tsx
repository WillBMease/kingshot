// Every player we track in the kingdom, for scouting: filter to players outside IXO/FLO or with no
// alliance, by Town Center, and sort by power, 7-day growth or Town Center.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getDirectory, PAGE, SCOPES, SORTS, type PlayerFilter, type Scope, type Sort } from "@/lib/players";
import { tagOfAid } from "@/lib/config";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Empty, PageHeader, Placeholder, Section, Stat, StatGrid } from "@/components/kit";
import { MemberLink } from "@/components/Avatar";
import { Delta } from "@/components/Delta";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, TH } from "@/components/table-kit";

export const metadata = { title: "Players" };

const SCOPE_LABEL: Record<Scope, string> = { outside: "Not in our alliances", free: "No alliance", all: "Everyone" };
const SORT_LABEL: Record<Sort, string> = { power: "Power", growth: "7-day growth", tc: "Town Center" };
const TCS = [null, 20, 23, 25, 27] as const;

type SP = Awaited<PageProps<"/players">["searchParams"]>;
const one = (v: SP[string]) => (Array.isArray(v) ? v[0] : v);

function parse(sp: SP): PlayerFilter {
  const scope = SCOPES.find((s) => s === one(sp.scope)) ?? "outside";
  const sort = SORTS.find((s) => s === one(sp.sort)) ?? "power";
  const tc = Number(one(sp.tc));
  const page = Number(one(sp.page));
  return { scope, sort, tc: Number.isInteger(tc) && tc > 0 ? tc : null, offMap: one(sp.offmap) === "1", page: Number.isInteger(page) && page > 0 ? page : 0 };
}
function href(f: PlayerFilter, change: Partial<PlayerFilter>): string {
  const n = { ...f, page: 0, ...change };
  const q = new URLSearchParams();
  if (n.scope !== "outside") q.set("scope", n.scope);
  if (n.sort !== "power") q.set("sort", n.sort);
  if (n.tc) q.set("tc", String(n.tc));
  if (n.offMap) q.set("offmap", "1");
  if (n.page) q.set("page", String(n.page));
  const s = q.toString();
  return s ? `/players?${s}` : "/players";
}

export default function PlayersPage({ searchParams }: PageProps<"/players">) {
  return (
    <>
      <PageHeader title="Players"
        sub="Everyone we track in the kingdom: the top 100 alliances, the player leaderboards and anyone we've followed since. For scouting recruits."
        actions={<Link href="/compare" className="text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Compare players →</Link>} />
      <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="h-96" /></>}>
        <Directory searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function Chip({ to, on, children }: { to: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link href={to} scroll={false} aria-current={on ? "true" : undefined}
      className={cn("inline-flex h-7 items-center rounded-full border px-2.5 text-xs whitespace-nowrap transition-colors",
        on ? "border-transparent bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
      {children}
    </Link>
  );
}

async function Directory({ searchParams }: { searchParams: PageProps<"/players">["searchParams"] }) {
  await connection();
  const f = parse(await searchParams);
  const d = await getDirectory(f);
  const pages = Math.max(1, Math.ceil(d.total / PAGE));
  const from = f.page * PAGE;

  return (
    <>
      <StatGrid cols={4}>
        <Stat label="Tracked" value={d.counts.tracked.toLocaleString()} foot="seen in the last 2 weeks" />
        <Stat label="On the map" value={d.counts.onMap.toLocaleString()} foot="cities that exist now" />
        <Stat label="No alliance" value={d.counts.free.toLocaleString()} foot="on the map, free to recruit" />
        <Stat label="In our alliances" value={d.counts.ours.toLocaleString()} foot="[IXO] and [FLO]" />
      </StatGrid>

      <div className="mb-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {SCOPES.map((s) => <Chip key={s} to={href(f, { scope: s })} on={f.scope === s}>{SCOPE_LABEL[s]}</Chip>)}
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <Chip to={href(f, { offMap: !f.offMap })} on={f.offMap}>Include players with no city</Chip>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Town Center</span>
          {TCS.map((t) => <Chip key={t ?? 0} to={href(f, { tc: t })} on={f.tc === t}>{t ? `${t}+` : "Any"}</Chip>)}
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <span className="text-xs text-muted-foreground">Sort</span>
          {SORTS.map((s) => <Chip key={s} to={href(f, { sort: s })} on={f.sort === s}>{SORT_LABEL[s]}</Chip>)}
        </div>
      </div>

      {d.players.length ? (
        <Section flush title={`${d.total.toLocaleString()} player${d.total === 1 ? "" : "s"}`}
          description={pages > 1 ? `Showing ${from + 1}–${from + d.players.length}` : undefined}
          action={pages > 1 && (
            <div className="flex items-center gap-1 text-xs">
              {f.page > 0 && <Link href={href(f, { page: f.page - 1 })} aria-label="Previous page" className="rounded p-1 hover:bg-accent"><ChevronLeft className="size-4" /></Link>}
              <span className="font-mono text-muted-foreground">{f.page + 1}/{pages}</span>
              {f.page + 1 < pages && <Link href={href(f, { page: f.page + 1 })} aria-label="Next page" className="rounded p-1 hover:bg-accent"><ChevronRight className="size-4" /></Link>}
            </div>
          )}>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow>
                <TableHead className={cn(TH, "w-10 text-right")}>#</TableHead>
                <TableHead className={TH}>Player</TableHead>
                <TableHead className={cn(TH, "hidden sm:table-cell")}>Alliance</TableHead>
                <TableHead className={cn(TH, "text-right")}>Power</TableHead>
                <TableHead className={cn(TH, "text-right")}>7 days</TableHead>
                <TableHead className={cn(TH, "hidden text-right md:table-cell")}>TC</TableHead>
                <TableHead className={cn(TH, "hidden text-right lg:table-cell")}>City</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.players.map((p, i) => {
                const tag = tagOfAid(p.aid);
                return (
                  <TableRow key={p.uid}>
                    <TableCell className={cn(NUM, "text-muted-foreground")}>{from + i + 1}</TableCell>
                    <TableCell className="max-w-48">
                      <MemberLink uid={p.uid} name={p.name} avatar={p.avatar} size={28}
                        sub={<span className="sm:hidden">{p.abbr ? `[${p.abbr}]` : "No alliance"}{p.tc ? ` · TC${p.tc}` : ""}</span>} />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {tag ? <Link href={`/${tag}`} className="font-mono text-xs font-semibold text-brand hover:underline">[{tag}]</Link>
                        : p.aid ? <Link href={`/kingdom/${p.aid}`} className="font-mono text-xs font-semibold hover:underline">[{p.abbr ?? p.aid}]</Link>
                        : <span className="text-xs text-muted-foreground">None</span>}
                    </TableCell>
                    <TableCell className={NUM}>{fmt(p.power)}</TableCell>
                    <TableCell className={cn(NUM, "text-xs")} title={p.gain != null ? `over ${p.gainDays} day${p.gainDays === 1 ? "" : "s"}` : "needs a second day of readings"}>
                      <Delta value={p.gain} />
                    </TableCell>
                    <TableCell className={cn(NUM, "hidden md:table-cell")}>{p.tc ?? "–"}</TableCell>
                    <TableCell className={cn(NUM, "hidden text-xs lg:table-cell")}>
                      {p.x != null && p.y != null
                        ? <Link href={`/map?uid=${p.uid}`} className="hover:underline">{p.x}, {p.y}</Link>
                        : <span className="text-muted-foreground">no city</span>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Section>
      ) : <Empty card>No players match these filters.</Empty>}
      <p className="text-xs text-muted-foreground">
        The 7-day change compares each player&apos;s latest reading with the earliest from the last 7 days, so it fills in as days pass.
        Players with no city were removed from the map (inactive for about 3 weeks) or left the kingdom.
      </p>
    </>
  );
}
