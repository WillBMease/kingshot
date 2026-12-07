"use client";
// The compact refresh-status chip in the top bar and its popover. Data comes from Freshness (server).
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

export type FreshState = "ok" | "warn" | "bad" | "none";
export type FreshRow = {
  key: string; label: string; every: string; state: FreshState;
  ago: string; exact: string | null; failed: { at: string; message: string } | null;
};

const DOT: Record<FreshState, string> = { ok: "bg-good", warn: "bg-warn", bad: "bg-bad", none: "bg-border" };
const TEXT: Record<FreshState, string> = { ok: "text-foreground", warn: "text-warn", bad: "text-bad", none: "text-muted-foreground" };
const RANK: Record<FreshState, number> = { ok: 0, none: 1, warn: 2, bad: 3 };
const SUMMARY: Record<FreshState, string> = {
  ok: "All data is up to date", none: "Some data hasn't been collected yet",
  warn: "Some data is overdue", bad: "A collection job failed",
};

export function FreshnessView({ rows }: { rows: FreshRow[] }) {
  const worst = rows.reduce<FreshState>((w, r) => (RANK[r.state] > RANK[w] ? r.state : w), "ok");
  const roster = rows[0];
  const short = roster.ago.replace(/ ago$/, ""); // "2h ago" → "2h" on narrow screens
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Data freshness: ${SUMMARY[worst]}. Rosters updated ${roster.ago}.`}
        className="inline-flex h-8 flex-none items-center gap-1.5 rounded-md px-1.5 sm:px-2 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
      >
        <i aria-hidden className={cn("size-2 rounded-full", DOT[worst])} />
        <span className="hidden sm:inline">Updated</span>
        <span className={cn("font-mono font-medium", worst === "ok" ? "text-foreground" : TEXT[worst])}>
          <span className="sm:hidden">{short}</span><span className="hidden sm:inline">{roster.ago}</span>
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b px-3 py-2.5">
          <p className="text-sm font-semibold">{SUMMARY[worst]}</p>
          <p className="text-xs text-muted-foreground">When each kind of data was last collected.</p>
        </div>
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.key} className="px-3 py-2">
              <div className="flex items-baseline gap-2 text-[13px]">
                <i aria-hidden className={cn("size-1.5 flex-none translate-y-[-1px] rounded-full", DOT[r.state])} />
                <span className="min-w-0 flex-1 truncate font-medium">{r.label}</span>
                <span className={cn("font-mono text-xs", TEXT[r.state])}>{r.ago}</span>
              </div>
              <div className="pl-3.5 text-xs text-muted-foreground">
                {r.every}{r.exact ? ` · ${r.exact}` : ""}
                {r.state === "warn" && " · overdue"}
              </div>
              {r.failed && (
                <p className="mt-1 pl-3.5 text-xs text-bad">
                  Last attempt failed {r.failed.at}: <span className="break-words text-muted-foreground">{r.failed.message}</span>
                </p>
              )}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
