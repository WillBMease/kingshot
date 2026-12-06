"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import type { ParticipationRow } from "@/lib/participation";
import { fmt, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MemberLink } from "./Avatar";
import { Delta } from "./Delta";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { ShowMore } from "./ShowMore";

type Head = { label: string; sub?: string; title?: string };
type Col = Head & {
  id: string; num?: boolean; asc?: boolean;
  /** Extra classes for both the header and the cells, e.g. hiding the column on phones. */
  className?: string;
  value: (r: ParticipationRow) => number | string | null; // sort value; null sorts last
  cell: (r: ParticipationRow) => React.ReactNode;
  csv: (r: ParticipationRow) => unknown;
};

const FLAG_ICON = { bad: "■", warn: "!", info: "●" } as const;
const FLAG_VARIANT = { bad: "bad", warn: "warn", info: "info" } as const;

// First column stays put while the rest scroll sideways.
const STICKY = "sticky left-0 z-10 bg-card pl-4";
const SUB = "block font-mono text-[11px] text-muted-foreground";

function placement(s: { rank: number | null; score: number | null } | null, missing: string, missingTitle: string) {
  if (!s) return <span className="text-muted-foreground" title={missingTitle}>{missing}</span>;
  return <><span className="text-[12.5px] font-semibold">{s.rank != null ? `#${s.rank}` : "–"}</span><span className={SUB}>{fmt(s.score)}</span></>;
}

const FILTERS: { id: string; label: string; fn: (r: ParticipationRow) => boolean }[] = [
  { id: "all", label: "All", fn: () => true },
  { id: "flagged", label: "Flagged", fn: (r) => r.flags.some((f) => f.tone !== "info") },
  { id: "flat", label: "No growth 3d+", fn: (r) => (r.flatDays ?? 0) >= 3 },
  { id: "events", label: "Placed in an event", fn: (r) => r.eventsPlaced > 0 },
  { id: "r4", label: "R4–R5", fn: (r) => (r.rank ?? 0) >= 4 },
];

export function ParticipationTable({ rows, events, kvkPhases, eventCount, fileStem }: {
  rows: ParticipationRow[];
  events: { short: string; cutoff: number | null; rowCount: number }[];
  kvkPhases: { label: string; final: boolean; cutoff: number | null }[];
  eventCount: number;
  fileStem: string;
}) {
  // Phones: Member, 7d growth, Flags. sm adds Power; md adds No growth, Events count and the first
  // KvK column; lg adds the per-event and per-day KvK columns.
  const cols = useMemo<Col[]>(() => [
    { id: "name", label: "Member", asc: true, value: (r) => r.name.toLowerCase(), csv: (r) => r.name, className: STICKY,
      cell: (r) => (
        <div className="w-[8.5rem] sm:w-44">
          <MemberLink uid={r.uid} name={r.name} avatar={r.avatar} size={28} sub={r.rank != null ? `R${r.rank}` : undefined} />
        </div>) },
    { id: "power", label: "Power", num: true, className: "hidden sm:table-cell", value: (r) => r.power, csv: (r) => r.power, cell: (r) => fmt(r.power) },
    { id: "d7", label: "7d growth", num: true, value: (r) => r.d7, csv: (r) => r.d7,
      cell: (r) => <><Delta value={r.d7} />{r.pct7 != null && <span className={SUB}>{r.pct7 > 0 ? "+" : ""}{pct(r.pct7)}</span>}</> },
    { id: "flat", label: "No growth", title: "Consecutive tracked days without a power gain", num: true, className: "hidden md:table-cell",
      value: (r) => r.flatDays, csv: (r) => r.flatDays, cell: (r) => (r.flatDays ? `${r.flatDays}d` : <span className="text-muted-foreground">–</span>) },
    ...events.map((e, i): Col => ({
      id: `ev${i}`, label: e.short.split(" · ")[0], sub: e.short.split(" · ")[1], num: true, asc: true, className: "hidden lg:table-cell",
      title: `${e.short}: kingdom rank and score. Only the top ${e.rowCount} are published${e.cutoff ? `; last place scored ${fmt(e.cutoff)}` : ""}.`,
      value: (r) => r.events[i]?.rank ?? null, csv: (r) => r.events[i]?.score ?? "",
      cell: (r) => placement(r.events[i], "below", `Not in the top ${e.rowCount}${e.cutoff ? ` (scored under ${fmt(e.cutoff)})` : ""}, or not in the kingdom then`),
    })),
    { id: "placed", label: "Events", sub: "top-100s", num: true, className: "hidden md:table-cell",
      title: `Event boards this member placed on, out of ${eventCount} stored`,
      value: (r) => r.eventsPlaced, csv: (r) => r.eventsPlaced, cell: (r) => (r.eventsPlaced ? `${r.eventsPlaced}/${eventCount}` : <span className="text-muted-foreground">0/{eventCount}</span>) },
    ...kvkPhases.map((p, i): Col => ({
      id: `kvk${i}`, label: i === 0 ? "KvK prep" : p.label, sub: i === 0 ? p.label : p.final ? "final" : "live", num: true,
      className: i === 0 ? "hidden md:table-cell" : "hidden lg:table-cell",
      title: `KvK prep points, ${p.label}. The board lists the top 100 across both kingdoms${p.cutoff ? `; last place scored ${fmt(p.cutoff)}` : ""}.`,
      value: (r) => r.kvk[i]?.score ?? null, csv: (r) => r.kvk[i]?.score ?? "",
      cell: (r) => placement(r.kvk[i], "–", "Not on this board (outside the top 100 across both kingdoms)"),
    })),
    { id: "flags", label: "Flags", className: "min-w-[8.5rem] pr-4 whitespace-normal",
      value: (r) => r.flags.filter((f) => f.tone !== "info").length || null,
      csv: (r) => r.flags.map((f) => f.text).join("; "),
      cell: (r) => <div className="flex flex-wrap gap-1">{r.flags.map((f) => (
        <Badge key={f.text} variant={FLAG_VARIANT[f.tone]} className="rounded-md">{FLAG_ICON[f.tone]} {f.text}</Badge>))}</div> },
  ], [events, kvkPhases, eventCount]);

  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ id: string; dir: 1 | -1 }>({ id: "power", dir: -1 });
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, rows.filter(f.fn).length])), [rows]);
  const shown = useMemo(() => {
    const col = cols.find((c) => c.id === sort.id) ?? cols[1];
    const fn = FILTERS.find((f) => f.id === filter)!.fn;
    const q = query.trim().toLowerCase();
    return rows.filter(fn).filter((r) => !q || r.name.toLowerCase().includes(q)).sort((a, b) => {
      const x = col.value(a), y = col.value(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number)) * sort.dir;
    });
  }, [rows, cols, sort, filter, query]);

  function exportCsv() {
    const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = cols.map((c) => [c.label, c.sub].filter(Boolean).join(" ")).map(esc).join(",");
    const body = shown.map((r) => cols.map((c) => esc(c.csv(r))).join(","));
    const url = URL.createObjectURL(new Blob([[head, ...body].join("\n")], { type: "text/csv;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `${fileStem}-${filter}.csv` }).click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 px-4 lg:flex-row lg:items-center">
        {/* Filter chips scroll sideways on phones instead of wrapping into several rows. */}
        <div className="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-1 lg:px-0 lg:pb-0">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border bg-well px-3 text-[13px] font-medium whitespace-nowrap transition-colors hover:border-muted-foreground aria-pressed:border-info aria-pressed:bg-info-soft aria-pressed:text-info">
              {f.label}<span className="font-mono text-muted-foreground">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Input type="search" placeholder="Search name" aria-label="Search members" value={query} onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-well lg:w-52 lg:flex-none" />
          <Button variant="outline" onClick={exportCsv} disabled={!shown.length} title="Download the rows shown as CSV">
            <Download />CSV
          </Button>
        </div>
      </div>
      <ShowMore rows={shown.length} noun="members">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {cols.map((c) => (
                <TableHead key={c.id} title={c.title}
                  aria-sort={c.id === sort.id ? (sort.dir > 0 ? "ascending" : "descending") : undefined}
                  className={cn("h-auto py-2 align-bottom", c.num && "text-right", c.className)}>
                  <button type="button"
                    onClick={() => setSort((s) => (s.id === c.id ? { id: c.id, dir: (-s.dir) as 1 | -1 } : { id: c.id, dir: c.asc ? 1 : -1 }))}
                    className={cn("inline-flex min-h-8 cursor-pointer flex-col justify-end text-[11px] font-semibold tracking-wider text-muted-foreground uppercase select-none hover:text-foreground",
                      c.num ? "items-end" : "items-start", c.id === sort.id && "text-foreground")}>
                    <span>{c.label}<span className="inline-block w-2.5 text-center">{c.id === sort.id ? (sort.dir > 0 ? "↑" : "↓") : ""}</span></span>
                    {c.sub && <span className="font-medium tracking-normal normal-case">{c.sub}</span>}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length ? shown.map((r) => (
              <TableRow key={r.uid}>
                {cols.map((c) => (
                  <TableCell key={c.id} className={cn(c.num && "text-right font-mono tabular-nums", c.className)}>{c.cell(r)}</TableCell>
                ))}
              </TableRow>
            )) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={cols.length} className="py-6 text-center text-muted-foreground">No members match.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </ShowMore>
    </>
  );
}
