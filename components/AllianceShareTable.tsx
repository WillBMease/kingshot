import type { AllianceShare } from "@/lib/events";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TH } from "./table-kit";


/**
 * Alliances on an event board: players placed, total score (bar), best rank. Tracked alliances highlighted.
 * Runs flush to the card edges. On phones the player count moves under the alliance name.
 */
export function AllianceShareTable({ rows, limit }: { rows: AllianceShare[]; limit?: number }) {
  const shown = limit ? rows.filter((r, i) => i < limit || r.tracked) : rows;
  const max = Math.max(...rows.map((r) => r.score), 1);
  const total = rows.reduce((a, r) => a + r.score, 0) || 1;
  return (
    <Table className="[&_tr>*:first-child]:pl-4 [&_tr>*:last-child]:pr-4">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={cn(TH, "sticky left-0 z-10 bg-card")}>Alliance</TableHead>
          <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Players</TableHead>
          <TableHead className={TH}>Score share</TableHead>
          <TableHead className={cn(TH, "text-right")}>Best</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {shown.map((r) => (
          <TableRow key={r.abbr} className={cn("border-grid", r.tracked && "bg-brand-soft hover:bg-brand-soft")}>
            <TableCell className={cn("sticky left-0 z-10", r.tracked ? "bg-brand-soft" : "bg-card")}>
              <span className="font-mono text-xs font-semibold">
                {r.abbr === "?" ? "Unknown" : r.abbr === "No alliance" ? r.abbr : `[${r.abbr}]`}
              </span>
              <span className="block font-mono text-[11px] text-muted-foreground sm:hidden">{r.players} player{r.players === 1 ? "" : "s"}</span>
            </TableCell>
            <TableCell className="hidden text-right font-mono sm:table-cell">{r.players}</TableCell>
            <TableCell className="w-full">
              <div className="flex min-w-28 items-center gap-2">
                <span className="h-2 flex-1 overflow-hidden rounded bg-grid">
                  <span className="block h-full rounded bg-series" style={{ width: `${(r.score / max) * 100}%` }} />
                </span>
                <span className="min-w-[46px] text-right font-mono text-xs">{fmt(r.score)} · {((r.score / total) * 100).toFixed(0)}%</span>
              </div>
            </TableCell>
            <TableCell className="text-right font-mono">#{r.best}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
