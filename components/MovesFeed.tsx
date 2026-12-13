"use client";
// The movement feed with its filters. Data comes from lib/moves.ts (server).
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Move, Side } from "@/lib/moves";
import { NO_ALLIANCE } from "@/lib/config";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MemberLink } from "./Avatar";
import { Empty } from "./kit";
import { ShowMore } from "./ShowMore";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

const FILTERS: { id: string; label: string; fn: (m: Move) => boolean }[] = [
  { id: "ours", label: "IXO & FLO", fn: (m) => !!(m.from?.tracked || m.to?.tracked) },
  { id: "switch", label: "Switches", fn: (m) => m.kind === "move" },
  { id: "all", label: "Everything", fn: () => true },
];

function Place({ s, fallback }: { s: Side | null; fallback: string }) {
  if (!s) return <span className="text-muted-foreground">{fallback}</span>;
  if (s.label === NO_ALLIANCE) return <span className="text-muted-foreground">no alliance</span>;
  const cls = cn("font-mono text-xs font-semibold", s.tracked ? "text-brand" : "text-foreground");
  const href = s.tracked ? `/${s.label}` : s.aid && s.watched ? `/kingdom/${s.aid}` : null;
  return href
    ? <Link href={href} className={cn(cls, "hover:underline hover:underline-offset-2")}>[{s.label}]</Link>
    : <span className={cls}>[{s.label}]</span>;
}

/** "Dec 6, 2:00 PM" in the viewer's time zone (server and browser zones can differ, hence suppressHydrationWarning). */
const at = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function MovesFeed({ moves }: { moves: Move[] }) {
  const [filter, setFilter] = useState("ours");
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, moves.filter(f.fn).length])), [moves]);
  const rows = moves.filter(FILTERS.find((f) => f.id === filter)!.fn);
  return (
    <>
      <div className="-mx-(--card-spacing) mb-3 overflow-x-auto px-(--card-spacing) [scrollbar-width:none]">
        <ToggleGroup type="single" variant="outline" value={filter} aria-label="Filter moves" onValueChange={(v) => { if (v) setFilter(v); }}>
          {FILTERS.map((f) => (
            <ToggleGroupItem key={f.id} value={f.id}
              className="rounded-full bg-well px-3 text-[13px] data-[state=on]:border-info data-[state=on]:bg-info-soft data-[state=on]:text-info">
              {f.label}<span className="font-mono text-muted-foreground">{counts[f.id]}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {rows.length ? (
        <ShowMore rows={rows.length} noun="moves" phone={10} wide={25}>
          <table className="w-full text-sm">
            <tbody>
              {rows.map((m) => (
                <tr key={`${m.uid}-${m.at}-${m.kind}`} className="border-t first:border-t-0">
                  <td className="py-2 pr-3 align-top">
                    <div className="max-w-44 sm:max-w-64">
                      <MemberLink uid={m.uid} name={m.name} avatar={m.avatar} size={28}
                        sub={m.wasName ? (
                          <span className="font-sans">
                            <span suppressHydrationWarning className="sm:hidden">{at(m.at)} · </span>was {m.wasName}
                          </span>
                        ) : <span suppressHydrationWarning className="font-sans sm:hidden">{at(m.at)}</span>} />
                    </div>
                  </td>
                  <td className="py-2 pr-3 align-middle">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <Place s={m.from} fallback="new" />
                      <ArrowRight aria-label="to" className="size-3.5 text-muted-foreground" />
                      <Place s={m.to} fallback="left" />
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-right align-middle font-mono text-xs whitespace-nowrap">{fmt(m.power)}</td>
                  <td className="hidden py-2 text-right align-middle text-xs whitespace-nowrap text-muted-foreground sm:table-cell"
                    suppressHydrationWarning title={`Changed between ${at(m.prevAt)} and ${at(m.at)}`}>{at(m.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ShowMore>
      ) : <Empty>No moves here yet. They show up as the hourly rosters change.</Empty>}
    </>
  );
}
