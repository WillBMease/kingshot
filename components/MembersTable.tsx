"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import type { MemberStat } from "@/lib/stats";
import { NO_ALLIANCE } from "@/lib/config";
import { fmt, idleText, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MemberLink } from "./Avatar";
import { Arrow, Delta, RankMove } from "./Delta";
import { EDGE, NUM, SortHead, STICKY } from "./table-kit";
import { Sparkline, sharedDomain, type PctDomain } from "./Sparkline";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "./ui/table";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";
import { ShowMore } from "./ShowMore";

type SortKey = "name" | "rank" | "tc" | "power" | "growthPct" | "d1" | "d7" | "pct7" | "d30" | "k7" | "flatDays" | "idleHours";
type Tone = "info" | "bad" | "warn" | "good";

function statusText(m: MemberStat): { tone: Tone; text: string } | null {
  if (m.isNew && m.firstSeen) return {
    tone: "info",
    text: m.returning ? `● Back ${m.firstSeen.slice(5)}` : m.cameFrom && m.cameFrom !== NO_ALLIANCE ? `● From ${m.cameFrom}` : `● New ${m.firstSeen.slice(5)}`,
  };
  if (m.flatDays != null && m.flatDays >= 7) return { tone: "bad", text: `■ Flat ${m.flatDays}d` };
  if (m.flatDays != null && m.flatDays >= 3) return { tone: "warn", text: `▲ Flat ${m.flatDays}d` };
  if (m.pct7 != null && m.pct7 >= 5) return { tone: "good", text: "★ Surging" };
  return null;
}

/**
 * Under the name: the status badge on phones (where the Status column is hidden), then a recent
 * rename ("was …") or the governor id.
 */
function StatusOrId({ m }: { m: MemberStat }) {
  const s = statusText(m);
  return (
    <>
      {s && <Badge variant={s.tone} className="mt-0.5 h-4 px-1.5 font-sans text-[10px] sm:hidden">{s.text}</Badge>}
      <span className={s ? "hidden sm:inline" : undefined}>
        {m.renamedFrom ? <span className="font-sans italic" title={`Previously ${m.renamedFrom}`}>was {m.renamedFrom}</span> : m.gid ?? ""}
      </span>
    </>
  );
}

function Rank({ m }: { m: MemberStat }) {
  return (
    <span className="whitespace-nowrap">
      <span className="font-mono text-xs font-semibold">{m.rank != null ? `R${m.rank}` : "–"}</span>{" "}
      <RankMove now={m.rank} was={m.rankWas} label={(n) => `R${n}`} higherIsBetter />
    </span>
  );
}

// Phones show Member (with its status badge under the name) / Power / 7d; `hide` adds the rest at sm, md and lg.
type Col = { k: SortKey | null; label: string; title?: string; num?: boolean; hide?: string; cell: (m: MemberStat, domain: PctDomain) => React.ReactNode };
const MD = "hidden md:table-cell", LG = "hidden lg:table-cell";
const COLS: Col[] = [
  { k: "name", label: "Member", cell: (m) => (
      <div className="max-w-36 sm:max-w-56">
        <MemberLink uid={m.uid} name={m.name} avatar={m.avatar} sub={<StatusOrId m={m} />} />
      </div>) },
  { k: "rank", label: "Rank", hide: MD, cell: (m) => <Rank m={m} /> },
  { k: "tc", label: "TC", num: true, hide: LG, cell: (m) => <>{m.tc ?? "–"}{m.tc30 != null && m.tc30 > 0 && <> <span className="text-good" title={`+${m.tc30} in 30d`}><Arrow up />{m.tc30}</span></>}</> },
  { k: "power", label: "Power", num: true, cell: (m) => fmt(m.power) },
  { k: "growthPct", label: "Tracked growth", hide: MD, title: "Power since they were first tracked (up to 90 days). Every row uses the same % scale, so steeper means faster growth.",
    cell: (m, domain) => m.growthPct == null
      ? <span className="text-muted-foreground" title="Growth shows once there's a second daily snapshot">1 snapshot so far</span>
      : (
      <div className="flex items-center gap-2">
        <Sparkline points={m.spark} domain={domain} />
        <span className={cn(NUM, "min-w-[62px]")}><Delta value={m.growthPct} format={pct} /></span>
      </div>) },
  { k: "d1", label: "1d", num: true, hide: LG, cell: (m) => <Delta value={m.d1} /> },
  { k: "d7", label: "7d", num: true, cell: (m) => <Delta value={m.d7} /> },
  { k: "pct7", label: "7d %", num: true, hide: MD, cell: (m) => <Delta value={m.pct7} format={pct} /> },
  { k: "d30", label: "30d", num: true, hide: LG, cell: (m) => <Delta value={m.d30} /> },
  { k: "k7", label: "Kills 7d", num: true, hide: LG, cell: (m) => <Delta value={m.k7} /> },
  { k: "idleHours", label: "Last grew", num: true, hide: "hidden sm:table-cell",
    title: "Time since their power last changed, from the hourly rosters. Any change counts: training, building, research.",
    cell: (m) => m.idleHours == null ? <span className="text-muted-foreground">–</span> : (
      <span className={cn(m.idleHours >= 72 ? "text-bad" : m.idleHours >= 24 ? "text-warn" : "text-muted-foreground")}>
        {m.idleAtLeast ? ">" : ""}{idleText(m.idleHours)}{m.idleAtLeast ? "" : " ago"}
      </span>) },
  { k: "flatDays", label: "Status", hide: "hidden sm:table-cell", cell: (m) => {
      const s = statusText(m);
      return s && <Badge variant={s.tone}>{s.text}</Badge>;
    } },
];

const FILTERS: { id: string; label: string; fn: (m: MemberStat) => boolean }[] = [
  { id: "all", label: "All", fn: () => true },
  { id: "flat", label: "Flat 3d+", fn: (m) => (m.flatDays ?? 0) >= 3 },
  { id: "growing", label: "Growing", fn: (m) => (m.d7 ?? 0) > 0 },
  { id: "idle", label: "Idle 24h+", fn: (m) => (m.idleHours ?? 0) >= 24 },
  { id: "new", label: "Joined this week", fn: (m) => m.isNew },
  { id: "r4", label: "R4–R5", fn: (m) => (m.rank ?? 0) >= 4 },
];

function toCsv(rows: MemberStat[]): string {
  const head = ["name", "governor_id", "rank", "tc", "power", "tracked_growth_pct", "tracked_days", "power_1d", "power_7d", "pct_7d", "power_30d", "kills_7d", "flat_days", "hours_since_growth", "status", "other_names"];
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((m) => [
    m.name, m.gid, m.rank != null ? `R${m.rank}` : "", m.tc, m.power,
    m.growthPct != null ? m.growthPct.toFixed(2) : "", m.growthDays || "", m.d1, m.d7,
    m.pct7 != null ? m.pct7.toFixed(2) : "", m.d30, m.k7, m.flatDays, m.idleHours != null ? `${m.idleAtLeast ? ">" : ""}${Math.floor(m.idleHours)}` : "", statusText(m)?.text.slice(2) ?? "", m.aka.join(" / "),
  ].map(cell).join(","));
  return [head.join(","), ...lines].join("\n");
}

export function MembersTable({ members, fileStem }: { members: MemberStat[]; fileStem: string }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "power", dir: -1 });

  // One % scale for the whole roster, so it stays put when filtering.
  const domain = useMemo(() => sharedDomain(members.map((m) => m.spark)), [members]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, members.filter(f.fn).length])), [members]);
  const rows = useMemo(() => {
    const fn = FILTERS.find((f) => f.id === filter)!.fn;
    const q = query.trim().toLowerCase();
    return members
      .filter(fn)
      .filter((m) => !q || [m.name, ...m.aka].some((n) => n.toLowerCase().includes(q)) || String(m.gid ?? "").includes(q))
      .sort((a, b) => {
        const x = a[sort.key], y = b[sort.key];
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number)) * sort.dir;
      });
  }, [members, filter, query, sort]);

  const onSort = (k: SortKey) =>
    setSort((s) => (s.key === k ? { key: k, dir: (-s.dir) as 1 | -1 } : { key: k, dir: k === "name" ? 1 : -1 }));

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${fileStem}-${filter}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 px-(--card-spacing) md:flex-row md:items-center">
        {/* filter chips scroll sideways on phones instead of wrapping */}
        <div className="-mx-(--card-spacing) min-w-0 overflow-x-auto px-(--card-spacing) [scrollbar-width:none] md:mx-0 md:px-0">
          <ToggleGroup type="single" variant="outline" value={filter} aria-label="Filter members"
            onValueChange={(v) => { if (v) setFilter(v); }}>
            {FILTERS.map((f) => (
              <ToggleGroupItem key={f.id} value={f.id}
                className="rounded-full bg-well px-3 text-[13px] data-[state=on]:border-info data-[state=on]:bg-info-soft data-[state=on]:text-info">
                {f.label}<span className="font-mono text-muted-foreground">{counts[f.id]}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="flex gap-2 md:ml-auto">
          <Input type="search" placeholder="Search name, old name or ID" aria-label="Search members"
            className="h-8 bg-well md:w-52" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button variant="outline" onClick={exportCsv} disabled={!rows.length} title="Download the rows shown as CSV">
            <Download />CSV
          </Button>
        </div>
      </div>
      <ShowMore rows={rows.length} noun="members">
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {COLS.map((c, i) => (
                <SortHead key={c.label} label={c.label} title={c.title} num={c.num} active={c.k === sort.key} dir={sort.dir}
                  className={cn(c.hide, i === 0 && STICKY)} onSort={c.k ? () => onSort(c.k!) : undefined} />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? rows.map((m) => (
              <TableRow key={m.uid} className="group/row hover:bg-well">
                {COLS.map((c, i) => (
                  <TableCell key={c.label} className={cn(c.num && NUM, c.hide, i === 0 && STICKY)}>{c.cell(m, domain)}</TableCell>
                ))}
              </TableRow>
            )) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={COLS.length} className="py-6 text-center text-muted-foreground">No members match.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </ShowMore>
    </>
  );
}
