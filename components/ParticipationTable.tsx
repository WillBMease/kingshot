"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ParticipationRow } from "@/lib/participation";
import { fmt, pct } from "@/lib/format";
import { Avatar } from "./Avatar";
import { Delta } from "./Delta";

type Head = { label: string; sub?: string; title?: string };
type Col = Head & {
  id: string; num?: boolean; asc?: boolean;
  value: (r: ParticipationRow) => number | string | null; // sort value; null sorts last
  cell: (r: ParticipationRow) => React.ReactNode;
  csv: (r: ParticipationRow) => unknown;
};

const FLAG_ICON = { bad: "■", warn: "!", info: "●" } as const;
const FLAG_CLS = { bad: "b-bad", warn: "b-warn", info: "b-new" } as const;

function placement(s: { rank: number | null; score: number | null } | null, missing: string, missingTitle: string) {
  if (!s) return <span className="zero" title={missingTitle}>{missing}</span>;
  return <><span className="cell-rank">{s.rank != null ? `#${s.rank}` : "–"}</span><span className="cell-sub">{fmt(s.score)}</span></>;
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
  const cols = useMemo<Col[]>(() => [
    { id: "name", label: "Member", asc: true, value: (r) => r.name.toLowerCase(), csv: (r) => r.name,
      cell: (r) => (
        <Link href={`/member/${r.uid}`} className="member-link with-avatar">
          <Avatar src={r.avatar} name={r.name} size={28} />
          <span><div className="name">{r.name}</div><div className="gid">{r.rank != null ? `R${r.rank}` : ""}</div></span>
        </Link>) },
    { id: "power", label: "Power", num: true, value: (r) => r.power, csv: (r) => r.power, cell: (r) => fmt(r.power) },
    { id: "d7", label: "7d growth", num: true, value: (r) => r.d7, csv: (r) => r.d7,
      cell: (r) => <><Delta value={r.d7} />{r.pct7 != null && <span className="cell-sub">{r.pct7 > 0 ? "+" : ""}{pct(r.pct7)}</span>}</> },
    { id: "flat", label: "No growth", title: "Consecutive tracked days without a power gain", num: true,
      value: (r) => r.flatDays, csv: (r) => r.flatDays, cell: (r) => (r.flatDays ? `${r.flatDays}d` : <span className="zero">–</span>) },
    ...events.map((e, i): Col => ({
      id: `ev${i}`, label: e.short.split(" · ")[0], sub: e.short.split(" · ")[1], num: true, asc: true,
      title: `${e.short}: kingdom rank and score. Only the top ${e.rowCount} are published${e.cutoff ? `; last place scored ${fmt(e.cutoff)}` : ""}.`,
      value: (r) => r.events[i]?.rank ?? null, csv: (r) => r.events[i]?.score ?? "",
      cell: (r) => placement(r.events[i], "below", `Not in the top ${e.rowCount}${e.cutoff ? ` (scored under ${fmt(e.cutoff)})` : ""}, or not in the kingdom then`),
    })),
    { id: "placed", label: "Events", sub: "top-100s", num: true, title: `Event boards this member placed on, out of ${eventCount} stored`,
      value: (r) => r.eventsPlaced, csv: (r) => r.eventsPlaced, cell: (r) => (r.eventsPlaced ? `${r.eventsPlaced}/${eventCount}` : <span className="zero">0/{eventCount}</span>) },
    ...kvkPhases.map((p, i): Col => ({
      id: `kvk${i}`, label: i === 0 ? "KvK prep" : p.label, sub: i === 0 ? p.label : p.final ? "final" : "live", num: true,
      title: `KvK prep points, ${p.label}. The board lists the top 100 across both kingdoms${p.cutoff ? `; last place scored ${fmt(p.cutoff)}` : ""}.`,
      value: (r) => r.kvk[i]?.score ?? null, csv: (r) => r.kvk[i]?.score ?? "",
      cell: (r) => placement(r.kvk[i], "–", "Not on this board (outside the top 100 across both kingdoms)"),
    })),
    { id: "flags", label: "Flags", value: (r) => r.flags.filter((f) => f.tone !== "info").length || null,
      csv: (r) => r.flags.map((f) => f.text).join("; "),
      cell: (r) => <div className="flags">{r.flags.map((f) => (
        <span key={f.text} className={`badge ${FLAG_CLS[f.tone]}`}>{FLAG_ICON[f.tone]} {f.text}</span>))}</div> },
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
      <div className="toolbar">
        {FILTERS.map((f) => (
          <button key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}<span className="n">{counts[f.id]}</span>
          </button>
        ))}
        <input type="search" placeholder="Search name" aria-label="Search members" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="chip" onClick={exportCsv} disabled={!shown.length} title="Download the rows shown as CSV">⤓ CSV</button>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.id} title={c.title} className={`${c.num ? "num " : ""}sortable`}
                  onClick={() => setSort((s) => (s.id === c.id ? { id: c.id, dir: (-s.dir) as 1 | -1 } : { id: c.id, dir: c.asc ? 1 : -1 }))}
                  aria-sort={c.id === sort.id ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                  {c.label}<span className="arrow">{c.id === sort.id ? (sort.dir > 0 ? "↑" : "↓") : ""}</span>
                  {c.sub && <span className="th-sub">{c.sub}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length ? shown.map((r) => (
              <tr key={r.uid}>{cols.map((c) => <td key={c.id} className={c.num ? "num" : ""}>{c.cell(r)}</td>)}</tr>
            )) : <tr><td colSpan={cols.length} className="empty">No members match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
