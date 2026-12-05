"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { MemberStat } from "@/lib/stats";
import { fmt, pct } from "@/lib/format";
import { Avatar } from "./Avatar";
import { Delta } from "./Delta";
import { Sparkline, sharedDomain, type PctDomain } from "./Sparkline";

type SortKey = "name" | "rank" | "tc" | "power" | "growthPct" | "d1" | "d7" | "pct7" | "d30" | "k7" | "flatDays";

function statusText(m: MemberStat): { cls: string; text: string } | null {
  if (m.isNew && m.firstSeen) return { cls: "b-new", text: m.cameFrom ? `● From ${m.cameFrom}` : `● New ${m.firstSeen.slice(5)}` };
  if (m.flatDays != null && m.flatDays >= 7) return { cls: "b-bad", text: `■ Flat ${m.flatDays}d` };
  if (m.flatDays != null && m.flatDays >= 3) return { cls: "b-warn", text: `▲ Flat ${m.flatDays}d` };
  if (m.pct7 != null && m.pct7 >= 5) return { cls: "b-good", text: "★ Surging" };
  return null;
}

function Rank({ m }: { m: MemberStat }) {
  const label = m.rank != null ? `R${m.rank}` : "–";
  if (m.rankWas == null || m.rank == null || m.rankWas === m.rank) return <span className="rk">{label}</span>;
  const up = m.rank > m.rankWas;
  return <><span className="rk">{label}</span> <span className={up ? "up" : "down"} title={`was R${m.rankWas}`}>{up ? "▲" : "▼"}</span></>;
}

type Col = { k: SortKey | null; label: string; title?: string; num?: boolean; cell: (m: MemberStat, domain: PctDomain) => React.ReactNode };
const COLS: Col[] = [
  { k: "name", label: "Member", cell: (m) => (
      <Link href={`/member/${m.uid}`} className="member-link with-avatar">
        <Avatar src={m.avatar} name={m.name} />
        <span><div className="name">{m.name}</div><div className="gid">{m.gid ?? ""}</div></span>
      </Link>) },
  { k: "rank", label: "Rank", cell: (m) => <Rank m={m} /> },
  { k: "tc", label: "TC", num: true, cell: (m) => <>{m.tc ?? "–"}{m.tc30 != null && m.tc30 > 0 && <> <span className="up" title={`+${m.tc30} in 30d`}>▲{m.tc30}</span></>}</> },
  { k: "power", label: "Power", num: true, cell: (m) => fmt(m.power) },
  { k: "growthPct", label: "Tracked growth", title: "Power since they were first tracked (up to 90 days). Every row uses the same % scale, so steeper means faster growth.",
    cell: (m, domain) => m.growthPct == null
      ? <span className="zero" title="Growth shows once there's a second daily snapshot">1 snapshot so far</span>
      : (
      <div className="growth">
        <Sparkline points={m.spark} domain={domain} />
        <span className="num"><Delta value={m.growthPct} format={pct} /></span>
      </div>) },
  { k: "d1", label: "1d", num: true, cell: (m) => <Delta value={m.d1} /> },
  { k: "d7", label: "7d", num: true, cell: (m) => <Delta value={m.d7} /> },
  { k: "pct7", label: "7d %", num: true, cell: (m) => <Delta value={m.pct7} format={pct} /> },
  { k: "d30", label: "30d", num: true, cell: (m) => <Delta value={m.d30} /> },
  { k: "k7", label: "Kills 7d", num: true, cell: (m) => <Delta value={m.k7} /> },
  { k: "flatDays", label: "Status", cell: (m) => {
      const s = statusText(m);
      return s && <span className={`badge ${s.cls}`}>{s.text}</span>;
    } },
];

const FILTERS: { id: string; label: string; fn: (m: MemberStat) => boolean }[] = [
  { id: "all", label: "All", fn: () => true },
  { id: "flat", label: "Flat 3d+", fn: (m) => (m.flatDays ?? 0) >= 3 },
  { id: "growing", label: "Growing", fn: (m) => (m.d7 ?? 0) > 0 },
  { id: "new", label: "New this week", fn: (m) => m.isNew },
  { id: "r4", label: "R4–R5", fn: (m) => (m.rank ?? 0) >= 4 },
];

function toCsv(rows: MemberStat[]): string {
  const head = ["name", "governor_id", "rank", "tc", "power", "tracked_growth_pct", "tracked_days", "power_1d", "power_7d", "pct_7d", "power_30d", "kills_7d", "flat_days", "status"];
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((m) => [
    m.name, m.gid, m.rank != null ? `R${m.rank}` : "", m.tc, m.power,
    m.growthPct != null ? m.growthPct.toFixed(2) : "", m.growthDays || "", m.d1, m.d7,
    m.pct7 != null ? m.pct7.toFixed(2) : "", m.d30, m.k7, m.flatDays, statusText(m)?.text.slice(2) ?? "",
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
      .filter((m) => !q || m.name.toLowerCase().includes(q) || String(m.gid ?? "").includes(q))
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
      <div className="toolbar">
        {FILTERS.map((f) => (
          <button key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}<span className="n">{counts[f.id]}</span>
          </button>
        ))}
        <input type="search" placeholder="Search name or ID" aria-label="Search members"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="chip" onClick={exportCsv} disabled={!rows.length} title="Download the rows shown as CSV">
          ⤓ CSV
        </button>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.label} className={`${c.num ? "num " : ""}${c.k ? "sortable" : ""}`} title={c.title}
                  onClick={c.k ? () => onSort(c.k!) : undefined}
                  aria-sort={c.k === sort.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                  {c.label}<span className="arrow">{c.k === sort.key ? (sort.dir > 0 ? "↑" : "↓") : ""}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((m) => (
              <tr key={m.uid}>
                {COLS.map((c) => <td key={c.label} className={c.num ? "num" : ""}>{c.cell(m, domain)}</td>)}
              </tr>
            )) : (
              <tr><td colSpan={COLS.length} className="empty">No members match.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
