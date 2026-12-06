import type { BreakdownRow, Breakdowns as B } from "@/lib/stats";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Section } from "./kit";
import { Delta } from "./Delta";
import { Badge } from "./ui/badge";
import { CARD_GRID, EDGE, NUM, ShareBar, TH } from "./table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const pct1 = (n: number) => n.toFixed(1) + "%";

function BreakdownTable({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  return (
    <Section title={title} flush>
      <div className="@container">
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={TH}>Group</TableHead>
              <TableHead className={cn(TH, NUM, "hidden @sm:table-cell")}>Members</TableHead>
              <TableHead className={TH}>Share of power</TableHead>
              <TableHead className={cn(TH, NUM, "hidden @md:table-cell")} title="Average power per member">Avg</TableHead>
              <TableHead className={cn(TH, NUM)} title="Average 7-day % growth of members in this group">7d avg</TableHead>
              <TableHead className={cn(TH, NUM)} title="Members with no power change for 3+ days">Flat</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.key} className="hover:bg-well">
                <TableCell><span className="font-mono text-xs font-semibold">{r.label}</span></TableCell>
                <TableCell className={cn(NUM, "hidden @sm:table-cell")}>{r.count}</TableCell>
                <TableCell>
                  <ShareBar fraction={Math.max(r.share, 0.005)} title={`${fmt(r.power)} total`}>
                    {(r.share * 100).toFixed(1)}%
                  </ShareBar>
                </TableCell>
                <TableCell className={cn(NUM, "hidden @md:table-cell")}>{fmt(r.avg)}</TableCell>
                <TableCell className={NUM}><Delta value={r.growth7} format={pct1} /></TableCell>
                <TableCell className={NUM}>
                  {r.flat ? <Badge variant="warn">{r.flat}</Badge> : <span className="text-muted-foreground">0</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  );
}

export function Breakdowns({ data }: { data: B }) {
  return (
    <div className={CARD_GRID}>
      <BreakdownTable title="By alliance rank" rows={data.byRank} />
      <BreakdownTable title="By Town Center" rows={data.byTc} />
      <BreakdownTable title="By power band" rows={data.byBand} />
    </div>
  );
}
