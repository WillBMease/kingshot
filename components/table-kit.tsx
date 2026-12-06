// Shared table styling on top of components/ui/table. See docs/design-system.md ("Tables").
import type { ReactNode } from "react";
import { TableHead } from "./ui/table";
import { cn } from "@/lib/utils";

/** Header cell look: small uppercase muted labels. */
export const TH = "h-9 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase";
/** Numeric cell: right-aligned monospace. */
export const NUM = "text-right font-mono tabular-nums";
/** Pads the first/last cells of an edge-to-edge (`Section flush`) table to line up with the card. */
export const EDGE = "[&_tr>*:first-child]:pl-(--card-spacing) [&_tr>*:last-child]:pr-(--card-spacing)";
/** Sticky first column for wide tables: names stay visible while the rest scrolls sideways. */
export const STICKY = "sticky left-0 z-10 bg-card group-hover/row:bg-well";
/**
 * Grid of small table cards. Their optional columns follow the card's width (container queries:
 * wrap the table in `@container`, then `@sm:`/`@md:`), not the viewport's.
 */
export const CARD_GRID = "mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3 [&>*]:mb-0";

/** A horizontal bar (share of the largest/total) with its value. */
export function ShareBar({ fraction, children, title }: { fraction: number; children: ReactNode; title?: string }) {
  return (
    <div className="flex min-w-28 items-center gap-2" title={title}>
      <span className="h-2 flex-1 overflow-hidden rounded bg-grid">
        <span className="block h-full rounded bg-series" style={{ width: `${fraction * 100}%` }} />
      </span>
      <span className={cn(NUM, "min-w-11 text-xs")}>{children}</span>
    </div>
  );
}

/** A column header that sorts on click/tap. `aria-sort` stays on the <th>. Use from client components. */
export function SortHead({ label, title, num, active, dir, onSort, className }: {
  label: string; title?: string; num?: boolean; active: boolean; dir: 1 | -1; onSort?: () => void; className?: string;
}) {
  return (
    <TableHead title={title} className={cn(TH, num && NUM, "font-sans", className)}
      aria-sort={active ? (dir > 0 ? "ascending" : "descending") : undefined}>
      {onSort ? (
        <button type="button" onClick={onSort}
          className="inline-flex h-full cursor-pointer items-center gap-0.5 uppercase select-none hover:text-foreground">
          {label}<span className="inline-block w-2.5 text-center" aria-hidden>{active ? (dir > 0 ? "↑" : "↓") : ""}</span>
        </button>
      ) : label}
    </TableHead>
  );
}
