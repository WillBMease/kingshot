// Kingdoms against others of the same age: the strength badge, the per-measure table and the ranking lists.
import Link from "next/link";
import { METRICS, verdict } from "@/lib/kingdomNorm";
import type { AgeReport, KvkLessons, RatedKingdom } from "@/lib/kingdomAge";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Delta } from "./Delta";
import { Badge } from "./ui/badge";
import { EDGE, NUM, TH } from "./table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

/** "+12%" vs a typical kingdom. Neutral colour: a strong neighbour isn't good news. */
export const vsTypical = (ratio: number | null | undefined) =>
  ratio == null ? "–" : `${ratio >= 0 ? "+" : "−"}${Math.abs(ratio * 100).toFixed(Math.abs(ratio) < 0.1 ? 1 : 0)}%`;

/** A rating in words with its number (0–100, 50 = typical). `plain` drops the colour, for other kingdoms. */
export function StrengthBadge({ score, plain }: { score: number | null | undefined; plain?: boolean }) {
  if (score == null) return <span className="text-muted-foreground">–</span>;
  const v = verdict(score);
  return <Badge variant={plain ? (v.tone === "muted" ? "muted" : "outline") : v.tone} title={`Stronger than about ${Math.round(score)}% of kingdoms its age`}><span className="max-sm:hidden">{v.label} · </span>{Math.round(score)}</Badge>;
}

/** Where a value sits among its peers: a tick on a 0–100 track with the middle half shaded. */
function Place({ pct }: { pct: number }) {
  return (
    <span className="flex min-w-24 items-center gap-2" title={`Higher than ${Math.round(pct)}% of kingdoms this age`}>
      <span className="relative h-2 flex-1 rounded bg-grid">
        <span className="absolute inset-y-0 left-1/4 w-1/2 bg-muted-foreground/30" />
        <span className="absolute -inset-y-0.5 w-1 -translate-x-1/2 rounded bg-series" style={{ left: `${Math.min(99, Math.max(1, pct))}%` }} />
      </span>
      <span className={cn(NUM, "w-7 text-xs")}>{Math.round(pct)}</span>
    </span>
  );
}

/** Each measure against what's typical at that age; with `them`, a second kingdom alongside. */
export function MeasureTable({ k, name, them, themName }: { k: RatedKingdom; name: string; them?: RatedKingdom | null; themName?: string }) {
  const rows = METRICS.filter((m) => k.by[m.key]);
  return (
    <Table className={EDGE}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={TH}>Measure</TableHead>
          <TableHead className={cn(TH, "text-right")}>{name}</TableHead>
          <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Typical</TableHead>
          <TableHead className={cn(TH, "text-right")}>vs typical</TableHead>
          <TableHead className={cn(TH, "hidden sm:table-cell", them && "sm:hidden md:table-cell")} title="Out of 100: the share of same-age kingdoms it beats; the shaded part is the middle half">Beats % of peers</TableHead>
          {them && <TableHead className={cn(TH, "text-right")} title="Each against its own age">{themName} vs typical</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((m) => {
          const j = k.by[m.key]!;
          return (
            <TableRow key={m.key} className="border-grid">
              <TableCell title={m.note} className={m.core ? "font-medium" : undefined}>{m.label}</TableCell>
              <TableCell className={NUM}>{fmt(j.value)}</TableCell>
              <TableCell className={cn(NUM, "hidden text-muted-foreground sm:table-cell")}>{fmt(Math.round(j.expected))}</TableCell>
              <TableCell className={NUM}>{vsTypical(j.ratio)}<span className="block text-[11px] text-muted-foreground sm:hidden">beats {Math.round(j.pct)}%</span></TableCell>
              <TableCell className={cn("hidden sm:table-cell", them && "sm:hidden md:table-cell")}><Place pct={j.pct} /></TableCell>
              {them && <TableCell className={NUM}>{vsTypical(them.by[m.key]?.ratio)}</TableCell>}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function KingdomRanking({ rows }: { rows: RatedKingdom[] }) {
  return (
    <Table className={EDGE}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={TH}>Kingdom</TableHead>
          <TableHead className={cn(TH, "text-right")}>Age</TableHead>
          <TableHead className={cn(TH, "text-right")} title="Top 100 players' combined power, against a typical kingdom of that age">Top 100</TableHead>
          <TableHead className={cn(TH, "text-right")}>Rating</TableHead>
          <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title="Change in rating over about two weeks">2 wk</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.kid} className={cn("border-grid", r.ours && "bg-brand-soft hover:bg-brand-soft")}>
            <TableCell className="font-mono font-semibold"><Link href={r.ours ? "/kingdoms" : `/kingdoms/${r.kid}`} className="hover:underline hover:underline-offset-2">#{r.kid}</Link>{r.ours && <span className="ml-1.5 font-sans text-xs text-brand">us</span>}</TableCell>
            <TableCell className={NUM}>{Math.floor(r.age)}d</TableCell>
            <TableCell className={NUM}>{vsTypical(r.by.top_players?.ratio)}</TableCell>
            <TableCell className={NUM}>{Math.round(r.score!)}</TableCell>
            <TableCell className={cn(NUM, "hidden sm:table-cell")}><Delta value={r.was != null ? Math.round(r.score! - r.was) : null} format={String} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const AHEAD = ["top_players", "top_alliances", "heroes", "gear", "troops"] as const;

/** What a typical kingdom looks like further on, and where we'd be if we keep our current lead or gap. */
export function AheadTable({ r }: { r: AgeReport }) {
  return (
    <Table className={EDGE}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={TH}>Measure</TableHead>
          <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Us now</TableHead>
          {r.ahead.map((a, i) => <TableHead key={a.days} className={cn(TH, "text-right", i > 1 && "hidden sm:table-cell")}>Day {a.age}</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>
        {AHEAD.filter((m) => r.us.by[m]).map((m) => (
          <TableRow key={m} className="border-grid">
            <TableCell className="whitespace-normal">{METRICS.find((x) => x.key === m)!.label}</TableCell>
            <TableCell className={cn(NUM, "hidden sm:table-cell")}>{fmt(r.us.by[m]!.value)}</TableCell>
            {r.ahead.map((a, i) => (
              <TableCell key={a.days} className={cn(NUM, i > 1 && "hidden sm:table-cell")}>
                {a.by[m] ? <>{fmt(Math.round(a.by[m]!.ours))}<span className="block text-[11px] text-muted-foreground">typical {fmt(Math.round(a.by[m]!.normal))}</span></> : "–"}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const share = (won: number, n: number) => `${Math.round((won / n) * 100)}%`;

export function LessonsView({ l }: { l: NonNullable<KvkLessons> }) {
  return (
    <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
      <div>
        <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Kingdom ahead on this won prep</h3>
        <ul className="grid gap-1.5">
          {l.metrics.map((m) => (
            <li key={m.metric} className="flex items-center gap-3 text-[13px]">
              <span className="w-40 flex-none truncate">{METRICS.find((x) => x.key === m.metric)!.label}</span>
              <span className="relative h-2 flex-1 rounded bg-grid"><span className="absolute inset-y-0 left-0 rounded bg-series" style={{ width: share(m.won, m.n) }} /><span className="absolute -inset-y-0.5 left-1/2 w-px bg-foreground/60" title="50%: no better than a coin flip" /></span>
              <span className={cn(NUM, "w-10")}>{share(m.won, m.n)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">By how big the lead was (top 100 players)</h3>
        <Table>
          <TableHeader><TableRow className="hover:bg-transparent"><TableHead className={TH}>Lead</TableHead><TableHead className={cn(TH, "text-right")}>Pairs</TableHead><TableHead className={cn(TH, "text-right")}>Stronger side won</TableHead></TableRow></TableHeader>
          <TableBody>{l.gaps.map((g) => <TableRow key={g.label} className="border-grid"><TableCell>{g.label}</TableCell><TableCell className={NUM}>{g.n}</TableCell><TableCell className={NUM}>{share(g.won, g.n)}</TableCell></TableRow>)}</TableBody>
        </Table>
      </div>
    </div>
  );
}
