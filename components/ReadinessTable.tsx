"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ReadinessRow } from "@/lib/readiness";
import { fmt } from "@/lib/format";
import { Avatar } from "./Avatar";

type Key = "name" | "power" | "troopScore" | "vip" | "red" | "avgEnh" | "avgRefine" | "avgExcl" | "govGearScore" | "powerRank" | "killsRank";

const COLS: { k: Key | null; label: string; title?: string; num?: boolean; asc?: boolean; cell: (r: ReadinessRow) => React.ReactNode }[] = [
  { k: "name", label: "Member", asc: true, cell: (r) => (
      <Link href={`/member/${r.uid}`} className="member-link with-avatar">
        <Avatar src={r.avatar} name={r.name} size={28} />
        <span><div className="name">{r.name}</div><div className="gid">{r.rank != null ? `R${r.rank}` : ""}</div></span>
      </Link>) },
  { k: "power", label: "Power", num: true, cell: (r) => fmt(r.power) },
  { k: "troopScore", label: "Troops", title: "Best troop tier (TG = Truegold level)", cell: (r) => <span className="rk">{r.troop}</span> },
  { k: "vip", label: "VIP", num: true, cell: (r) => r.vip ?? "–" },
  { k: null, label: "Defense heroes", title: "Arena defense lineup. Hover for level and exclusive gear.", cell: (r) => (
      <div className="hero-strip">
        {r.heroes.map((h) => (
          <span key={h.name} className="hero-mini" title={`${h.name}: Lv ${h.level ?? "–"}, ${h.stars ?? 0}★, exclusive Lv ${h.excl ?? "–"}`}>
            <Avatar src={h.icon} name={h.name} size={24} />
            {h.excl ? <span className="hero-excl">{h.excl}</span> : null}
          </span>
        ))}
      </div>) },
  { k: "red", label: "Red gear", title: "Hero gear pieces at Red quality (out of 20)", num: true, cell: (r) => `${r.red}/${r.pieces}` },
  { k: "avgEnh", label: "Avg +", title: "Average hero gear enhancement", num: true, cell: (r) => (r.avgEnh != null ? `+${r.avgEnh.toFixed(0)}` : "–") },
  { k: "avgRefine", label: "Mastery", title: "Average mastery forging level", num: true, cell: (r) => r.avgRefine?.toFixed(1) ?? "–" },
  { k: "avgExcl", label: "Excl", title: "Average exclusive gear level", num: true, cell: (r) => r.avgExcl?.toFixed(1) ?? "–" },
  { k: "govGearScore", label: "Gov gear", title: "Governor gear score (hidden if the player hides it)", num: true,
    cell: (r) => (r.govGearHidden ? <span className="zero">hidden</span> : fmt(r.govGearScore)) },
  { k: "powerRank", label: "Power #", title: "Kingdom rank by personal power", num: true, asc: true, cell: (r) => (r.powerRank ? `#${r.powerRank}` : "–") },
  { k: "killsRank", label: "Kills #", title: "Kingdom rank by kills", num: true, asc: true, cell: (r) => (r.killsRank ? `#${r.killsRank}` : "–") },
];

export function ReadinessTable({ rows }: { rows: ReadinessRow[] }) {
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "power", dir: -1 });
  const [query, setQuery] = useState("");
  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => !q || r.name.toLowerCase().includes(q) || r.heroes.some((h) => h.name.toLowerCase().includes(q)))
      .sort((a, b) => {
        const x = a[sort.key], y = b[sort.key];
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number)) * sort.dir;
      });
  }, [rows, sort, query]);

  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="Search member or hero" aria-label="Search member or hero"
          value={query} onChange={(e) => setQuery(e.target.value)} style={{ marginLeft: 0 }} />
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.label} title={c.title} className={`${c.num ? "num " : ""}${c.k ? "sortable" : ""}`}
                  onClick={c.k ? () => setSort((s) => (s.key === c.k ? { key: c.k, dir: (-s.dir) as 1 | -1 } : { key: c.k!, dir: c.asc ? 1 : -1 })) : undefined}
                  aria-sort={c.k === sort.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                  {c.label}<span className="arrow">{c.k === sort.key ? (sort.dir > 0 ? "↑" : "↓") : ""}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.length ? sorted.map((r) => (
              <tr key={r.uid}>{COLS.map((c) => <td key={c.label} className={c.num ? "num" : ""}>{c.cell(r)}</td>)}</tr>
            )) : <tr><td colSpan={COLS.length} className="empty">No members match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
