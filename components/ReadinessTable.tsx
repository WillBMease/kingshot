"use client";

import { dayKey } from "@/lib/days";
import { useMemo, useState } from "react";
import type { ReadinessRow } from "@/lib/readiness";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Avatar, MemberLink } from "./Avatar";
import { EDGE, NUM, SortHead, STICKY } from "./table-kit";
import { Input } from "./ui/input";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "./ui/table";
import { ShowMore } from "./ShowMore";

type Key = "name" | "power" | "troopScore" | "vip" | "red" | "avgEnh" | "avgRefine" | "avgExcl" | "govStep" | "charmAvg" | "powerRank" | "killsRank";

// `hide` keeps phones to Member / Power / Troops; the rest appear on wider screens.
const COLS: { k: Key | null; label: string; title?: string; num?: boolean; asc?: boolean; hide?: string; cell: (r: ReadinessRow) => React.ReactNode }[] = [
  { k: "name", label: "Member", asc: true, cell: (r) => (
      <div className="max-w-36 sm:max-w-56">
        <MemberLink uid={r.uid} name={r.name} avatar={r.avatar} size={28} sub={r.rank != null ? `R${r.rank}` : undefined} />
      </div>) },
  { k: "power", label: "Power", num: true, cell: (r) => fmt(r.power) },
  { k: "troopScore", label: "Troops", title: "Best troop tier (TG = Truegold level)", cell: (r) => <span className="font-mono text-xs font-semibold">{r.troop}</span> },
  { k: "vip", label: "VIP", num: true, hide: "hidden md:table-cell", cell: (r) => r.vip ?? "–" },
  { k: null, label: "Defense heroes", title: "Arena defense lineup. Hover for level and exclusive gear.", hide: "hidden md:table-cell", cell: (r) => (
      <div className="flex gap-1">
        {r.heroes.map((h) => (
          <span key={h.name} className="relative inline-flex" title={`${h.name}: Lv ${h.level ?? "–"}, ${h.stars ?? 0}★, exclusive Lv ${h.excl ?? "–"}`}>
            <Avatar src={h.icon} name={h.name} size={24} />
            {h.excl ? (
              <span className="absolute -right-1 -bottom-1 rounded-sm border bg-card px-0.5 font-mono text-[9px] leading-tight font-semibold">{h.excl}</span>
            ) : null}
          </span>
        ))}
      </div>) },
  { k: "red", label: "Red gear", title: "Hero gear pieces at Red quality (out of 20)", num: true, hide: "hidden md:table-cell", cell: (r) => `${r.red}/${r.pieces}` },
  { k: "avgEnh", label: "Avg +", title: "Average hero gear enhancement", num: true, hide: "hidden md:table-cell", cell: (r) => (r.avgEnh != null ? `+${r.avgEnh.toFixed(0)}` : "–") },
  { k: "avgRefine", label: "Mastery", title: "Average mastery forging level", num: true, hide: "hidden lg:table-cell", cell: (r) => r.avgRefine?.toFixed(1) ?? "–" },
  { k: "avgExcl", label: "Excl", title: "Average exclusive gear level", num: true, hide: "hidden lg:table-cell", cell: (r) => r.avgExcl?.toFixed(1) ?? "–" },
  { k: "govStep", label: "Gov gear", title: "Typical governor gear piece. ~ = hidden in game, estimated from Molten Fort progress", num: true, hide: "hidden lg:table-cell",
    cell: (r) => <Est v={r.govStepLabel} est={r.gearEst} seen={r.gearSeen}
      title={r.govGearScore != null ? `Gear score ${fmt(r.govGearScore)}` : undefined} /> },
  { k: "charmAvg", label: "Charms", title: "Average governor charm level. ~ = hidden in game, estimated from Crystal Cave progress", num: true, hide: "hidden lg:table-cell",
    cell: (r) => <Est v={r.charmAvg != null ? r.charmAvg.toFixed(1) : null} est={r.charmEst} seen={r.gearSeen} /> },
  { k: "powerRank", label: "Power #", title: "Kingdom rank by personal power", num: true, asc: true, hide: "hidden lg:table-cell", cell: (r) => (r.powerRank ? `#${r.powerRank}` : "–") },
  { k: "killsRank", label: "Kills #", title: "Kingdom rank by kills", num: true, asc: true, hide: "hidden lg:table-cell", cell: (r) => (r.killsRank ? `#${r.killsRank}` : "–") },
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
      <div className="mb-3 px-(--card-spacing)">
        <Input type="search" placeholder="Search member or hero" aria-label="Search member or hero"
          className="h-9 bg-well sm:max-w-64" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <ShowMore rows={sorted.length} noun="members">
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {COLS.map((c, i) => (
                <SortHead key={c.label} label={c.label} title={c.title} num={c.num} active={c.k === sort.key} dir={sort.dir}
                  className={cn(c.hide, i === 0 && STICKY)}
                  onSort={c.k ? () => setSort((s) => (s.key === c.k ? { key: c.k, dir: (-s.dir) as 1 | -1 } : { key: c.k!, dir: c.asc ? 1 : -1 })) : undefined} />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.length ? sorted.map((r) => (
              <TableRow key={r.uid} className="group/row hover:bg-well">
                {COLS.map((c, i) => (
                  <TableCell key={c.label} className={cn(c.num && NUM, c.hide, i === 0 && STICKY)}>{c.cell(r)}</TableCell>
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

/** A value that may be an estimate (muted, leading ~) or last seen before the player hid it (dotted underline). */
function Est({ v, est, seen, title }: { v: string | null; est: boolean; seen?: string | null; title?: string }) {
  if (v == null) return <span className="text-muted-foreground">–</span>;
  if (est) return <span className="whitespace-nowrap text-muted-foreground" title="Hidden in game; estimated from Mystic Trial progress">~{v}</span>;
  if (seen) return (
    <span className="whitespace-nowrap underline decoration-muted-foreground/60 decoration-dotted underline-offset-4"
      title={`Hidden in game now; last seen visible ${dayKey(seen)}`}>{v}</span>
  );
  return <span className="whitespace-nowrap" title={title}>{v}</span>;
}
