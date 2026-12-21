// Outpost control: holdings per alliance (now, a week ago, captures) and the feed of captures and attacks.
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { OutpostActivity, OutpostEvent } from "@/lib/outpostHistory";
import { when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Empty, Section } from "@/components/kit";
import { ShowMore } from "@/components/ShowMore";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TH } from "./table-kit";

const href = (aid: number | null, tag: string | null) => (tag ? `/${tag}` : aid ? `/kingdom/${aid}` : null);

function Who({ s }: { s: OutpostEvent["from"] }) {
  if (!s.aid) return <span className="text-muted-foreground">unowned</span>;
  const h = href(s.aid, s.tag);
  const label = <span className={cn("font-mono text-xs font-semibold", s.tag && "text-brand")}>[{s.abbr ?? s.aid}]</span>;
  return h ? <Link href={h} className="hover:underline">{label}</Link> : label;
}

function Change({ now, then }: { now: number; then: number | null }) {
  if (then == null) return <span className="text-muted-foreground">–</span>;
  const d = now - then;
  if (!d) return <span className="text-muted-foreground">±0</span>;
  return <span className={d > 0 ? "text-good" : "text-bad"}>{d > 0 ? `+${d}` : d}</span>;
}

export function OutpostControl({ data }: { data: OutpostActivity }) {
  const { holdings, events, since } = data;
  const levels = [...new Set(holdings.flatMap((h) => h.levels.map((n, l) => (n ? l : -1)).filter((l) => l >= 0)))].sort((a, b) => b - a);
  return (
    <>
      <Section id="outposts" title="Outpost control" flush
        description={since
          ? <>Outposts held per alliance, checked every hour. Captures are counted since recording began on {when(since)}.</>
          : <>Outposts held per alliance, checked every hour. Capture history starts with the next hourly check.</>}>
        <Table className="[&_tr>*:first-child]:pl-4 [&_tr>*:last-child]:pr-4">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={TH}>Alliance</TableHead>
              <TableHead className={cn(TH, "text-right")}>Held</TableHead>
              <TableHead className={cn(TH, "text-right")}>7d change</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Taken · lost (7d)</TableHead>
              {levels.map((l) => <TableHead key={l} className={cn(TH, "hidden text-right md:table-cell")}>Lv {l}</TableHead>)}
              <TableHead className={cn(TH, "text-right")}>Open now</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {holdings.map((h) => (
              <TableRow key={h.aid ?? "none"} className={cn("border-grid", h.tag && "bg-brand-soft hover:bg-brand-soft")}>
                <TableCell><Who s={h} /></TableCell>
                <TableCell className="text-right font-mono">{h.held}</TableCell>
                <TableCell className="text-right font-mono"><Change now={h.held} then={h.heldWeekAgo} /></TableCell>
                <TableCell className="hidden text-right font-mono sm:table-cell">
                  {h.gained || h.lost ? <>{h.gained} · {h.lost}</> : <span className="text-muted-foreground">–</span>}
                </TableCell>
                {levels.map((l) => (
                  <TableCell key={l} className="hidden text-right font-mono md:table-cell">
                    {h.levels[l] ? h.levels[l] : <span className="text-muted-foreground">–</span>}
                  </TableCell>
                ))}
                <TableCell className="text-right font-mono">{h.vulnerable || <span className="text-muted-foreground">–</span>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
      <Section title="Outpost captures and attacks" flush
        description="Each change is seen by the hourly check, so it happened at some point in the hour before the time shown. Attacks are only caught when an outpost is mid-capture during a check.">
        {events.length ? (
          <ShowMore rows={events.length} noun="changes" phone={10} wide={25}>
            <table className="w-full text-sm">
              <tbody>
                {events.map((e) => (
                  <tr key={`${e.outpostId}-${e.at}`} className="border-t first:border-t-0">
                    <td className="py-2 pr-3 pl-4 align-middle">
                      <div className="font-medium">{e.name}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">Outpost #{e.outpostId}</div>
                    </td>
                    <td className="py-2 pr-3 align-middle">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {e.kind === "attacked" ? <>
                          <Who s={e.to} /><Badge variant="warn">under attack</Badge>
                        </> : <>
                          <Who s={e.from} /><ArrowRight aria-label="to" className="size-3.5 text-muted-foreground" /><Who s={e.to} />
                        </>}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-right align-middle text-xs whitespace-nowrap text-muted-foreground"
                      title={`Between ${when(e.prevAt)} and ${when(e.at)}`}>{when(e.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ShowMore>
        ) : <Empty>No captures or attacks seen{since ? " in the last 14 days" : " yet"}.</Empty>}
      </Section>
    </>
  );
}
