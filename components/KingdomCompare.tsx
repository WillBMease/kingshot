// Us vs the neighbouring kingdoms (likely KvK opponents): where we rank, and a table of each kingdom
// with links to its own page. Used on the kingdom page and /kingdoms.
import Link from "next/link";
import { KID, NEIGHBOR_RANGE } from "@/lib/config";
import { getNeighbors, getPairingStats, type Neighbor, type PairingStats } from "@/lib/neighbors";
import type { ReactNode } from "react";
import { fmt, pct } from "@/lib/format";
import { getRatings } from "@/lib/kingdomAge";
import { StrengthBadge } from "@/components/KingdomStrength";
import { cn } from "@/lib/utils";
import { Empty, Section, Stat, StatGrid } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, ShareBar, TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";

/** Growth over the last 7 days as a % of the power 7 days ago. */
export const growth7 = (n: Neighbor) =>
  n.power != null && n.gain7 != null && n.power - n.gain7 > 0 ? (n.gain7 / (n.power - n.gain7)) * 100 : null;

/**
 * A kingdom's KvK status: its current pair, or how likely it is to be our opponent by how close its number
 * is to ours: within the median pairing distance of new kingdoms last season ("likely", half of pairs) or
 * within the 90th percentile ("possible").
 */
export function KvkStatus({ n, stats }: { n: Neighbor; stats: PairingStats | null }) {
  if (n.kvk) return <Badge variant="info">{n.kvk.opponent ? `vs #${n.kvk.opponent}` : "bye"}</Badge>;
  const d = Math.abs(n.kid - KID);
  if (!n.ours && stats && d <= stats.median)
    return <Badge variant="brand" title={`Within ${stats.median} numbers of us, as half of new kingdoms' opponents were in season ${stats.season}`}>likely</Badge>;
  if (!n.ours && stats && d <= stats.p90)
    return <Badge variant="outline" title={`Within ${stats.p90} numbers of us, as 9 in 10 new kingdoms' opponents were in season ${stats.season}`}>possible</Badge>;
  return <Badge variant="muted">not yet</Badge>;
}

/** One sentence on how close in number new kingdoms' opponents were last season. */
export function pairingNote(stats: PairingStats | null): ReactNode {
  if (!stats) return null;
  return <> In KvK season {stats.season} the newest kingdoms were paired a median of {stats.median} numbers apart, and 9 in 10 within{" "}
    {stats.p90}: kingdoms within {stats.median} of us are marked <em>likely</em>, within {stats.p90} <em>possible</em>.</>;
}

const rankBy = (rows: Neighbor[], us: Neighbor, f: (n: Neighbor) => number | null) =>
  f(us) == null ? null : 1 + rows.filter((n) => (f(n) ?? -Infinity) > f(us)!).length;

export async function KingdomCompare({ id }: { id?: string }) {
  const [all, stats] = await Promise.all([getNeighbors(), getPairingStats()]);
  const rows = all.sort((a, b) => (b.power ?? 0) - (a.power ?? 0));
  const us = rows.find((r) => r.ours);
  const desc = <>Kingdoms #{KID - NEIGHBOR_RANGE}–#{KID + NEIGHBOR_RANGE}, opened around the same time as us: KvK pairs kingdoms of
    about the same age, so our opponent will very likely be one of these.{pairingNote(stats)} Updated daily; open a kingdom for its top alliances and players.</>;
  if (!rows.length || !us) {
    return <Section id={id} title="Us vs neighbouring kingdoms" description={desc}><Empty>No neighbour data yet. It&apos;s collected with the daily snapshot.</Empty></Section>;
  }
  const max = Math.max(...rows.map((r) => r.power ?? 0));
  const rating = new Map((await getRatings(rows.map((r) => r.kid))).map((r) => [r.kid, r.score]));
  const tiles: [string, number | null, string][] = [
    ["Kingdom power", rankBy(rows, us, (n) => n.power), fmt(us.power)],
    ["Top 10 players", rankBy(rows, us, (n) => n.top10), `${fmt(us.top10)} combined`],
    ["Active players", rankBy(rows, us, (n) => n.active7), `${fmt(us.active7)} in the last 7 days`],
    ["7-day growth", rankBy(rows, us, growth7), growth7(us) != null ? `+${pct(growth7(us)!)}` : "–"],
  ];
  return (
    <>
      <Section id={id} title="Us vs neighbouring kingdoms" description={desc}>
        <StatGrid cols={4} className="mb-0">
          {tiles.map(([label, rank, foot]) => (
            <Stat key={label} label={label} value={rank != null ? <>#{rank} <span className="text-base font-normal text-muted-foreground">of {rows.length}</span></> : "–"} foot={foot} />
          ))}
        </StatGrid>
      </Section>
      <Section flush>
        <ShowMore rows={rows.length} noun="kingdoms" wide={15}>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, "w-8 text-right")}>#</TableHead>
                <TableHead className={cn(TH, "sticky left-0 z-10 bg-card")}>Kingdom</TableHead>
                <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Age</TableHead>
                <TableHead className={TH}>Power</TableHead>
                <TableHead className={cn(TH, "hidden text-right md:table-cell")} title="Their power minus ours">vs us</TableHead>
                <TableHead className={cn(TH, "text-right")} title="Strength against kingdoms of the same age, 0-100 (50 is typical)"><Link href="/kingdoms" className="hover:text-foreground">For its age</Link></TableHead>
                <TableHead className={cn(TH, "text-right")} title="Combined power of the kingdom's top 10 players">Top 10</TableHead>
                <TableHead className={cn(TH, "hidden text-right lg:table-cell")} title="Players active in the last 7 days">Active</TableHead>
                <TableHead className={cn(TH, "hidden text-right lg:table-cell")}>7d growth</TableHead>
                <TableHead className={cn(TH, "hidden sm:table-cell")}>KvK</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => {
                const g = growth7(r);
                return (
                  <TableRow key={r.kid} className={cn("border-grid", r.ours && "bg-brand-soft hover:bg-brand-soft")}>
                    <TableCell className={cn(NUM, "text-xs text-muted-foreground")}>{i + 1}</TableCell>
                    <TableCell className={cn("sticky left-0 z-10 font-mono font-semibold whitespace-nowrap", r.ours ? "bg-brand-soft" : "bg-card")}>
                      <Link href={r.ours ? "/kingdom" : `/kingdoms/${r.kid}`} className="hover:underline hover:underline-offset-2">#{r.kid}</Link>
                      {r.ours && <span className="ml-1.5 font-sans text-xs font-medium text-brand">us</span>}
                    </TableCell>
                    <TableCell className={cn(NUM, "hidden sm:table-cell")} title={r.openedOn ? `Opened ${r.openedOn}` : undefined}>{r.ageDays != null ? `${r.ageDays}d` : "–"}</TableCell>
                    <TableCell><ShareBar fraction={max ? (r.power ?? 0) / max : 0}>{fmt(r.power)}</ShareBar></TableCell>
                    <TableCell className={cn(NUM, "hidden md:table-cell")}>{r.ours || r.power == null || us.power == null ? "–" : `${r.power >= us.power ? "+" : "−"}${fmt(Math.abs(r.power - us.power))}`}</TableCell>
                    <TableCell className="text-right"><StrengthBadge score={rating.get(r.kid)} plain={!r.ours} /></TableCell>
                    <TableCell className={NUM}>{fmt(r.top10)}</TableCell>
                    <TableCell className={cn(NUM, "hidden lg:table-cell")}>{fmt(r.active7)}</TableCell>
                    <TableCell className={cn(NUM, "hidden lg:table-cell")}>{g != null ? `+${pct(g)}` : "–"}</TableCell>
                    <TableCell className="hidden sm:table-cell"><KvkStatus n={r} stats={stats} /></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </ShowMore>
      </Section>
    </>
  );
}
