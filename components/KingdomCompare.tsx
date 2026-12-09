// Us vs the neighbouring kingdoms (likely KvK opponents): where we rank, and a table of each kingdom
// with links to its own page. Used on the kingdom page and /kingdoms.
import Link from "next/link";
import { KID, NEIGHBOR_RANGE } from "@/lib/config";
import { getNeighbors, type Neighbor } from "@/lib/neighbors";
import { fmt, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Empty, Section, Stat, StatGrid } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, ShareBar, TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";

/** Growth over the last 7 days as a % of the power 7 days ago. */
export const growth7 = (n: Neighbor) =>
  n.power != null && n.gain7 != null && n.power - n.gain7 > 0 ? (n.gain7 / (n.power - n.gain7)) * 100 : null;

const rankBy = (rows: Neighbor[], us: Neighbor, f: (n: Neighbor) => number | null) =>
  f(us) == null ? null : 1 + rows.filter((n) => (f(n) ?? -Infinity) > f(us)!).length;

export async function KingdomCompare({ id }: { id?: string }) {
  const rows = (await getNeighbors()).sort((a, b) => (b.power ?? 0) - (a.power ?? 0));
  const us = rows.find((r) => r.ours);
  const desc = <>Kingdoms #{KID - NEIGHBOR_RANGE}–#{KID + NEIGHBOR_RANGE}, opened around the same time as us: KvK pairs kingdoms of
    about the same age, so our opponent will very likely be one of these. Updated daily; open a kingdom for its top alliances and players.</>;
  if (!rows.length || !us) {
    return <Section id={id} title="Us vs neighbouring kingdoms" description={desc}><Empty>No neighbour data yet. It&apos;s collected with the daily snapshot.</Empty></Section>;
  }
  const max = Math.max(...rows.map((r) => r.power ?? 0));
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
                <TableHead className={cn(TH, "text-right")} title="Combined power of the kingdom's top 10 players">Top 10</TableHead>
                <TableHead className={cn(TH, "hidden text-right md:table-cell")} title="Players active in the last 7 days">Active</TableHead>
                <TableHead className={cn(TH, "hidden text-right lg:table-cell")}>7d growth</TableHead>
                <TableHead className={cn(TH, "hidden lg:table-cell")}>KvK</TableHead>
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
                    <TableCell className={NUM}>{fmt(r.top10)}</TableCell>
                    <TableCell className={cn(NUM, "hidden md:table-cell")}>{fmt(r.active7)}</TableCell>
                    <TableCell className={cn(NUM, "hidden lg:table-cell")}>{g != null ? `+${pct(g)}` : "–"}</TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {r.kvk ? <Badge variant="info">{r.kvk.opponent ? `vs #${r.kvk.opponent}` : "bye"}</Badge> : <Badge variant="muted">not yet</Badge>}
                    </TableCell>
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
