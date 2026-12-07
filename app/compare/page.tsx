// Compare up to four players side by side: today's standing, growth pace and power over the same days.
// For weighing a recruit against the members they'd sit next to, or two recruits against each other.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { X } from "lucide-react";
import { getComparison, MAX_COMPARE, parseIds, type Contender } from "@/lib/compare";
import type { TroopType } from "@/lib/profile";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Empty, Note, PageHeader, Placeholder, Section } from "@/components/kit";
import { Avatar } from "@/components/Avatar";
import { Delta } from "@/components/Delta";
import { PowerRace } from "@/components/charts";
import { ComparePicker } from "@/components/ComparePicker";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, TH } from "@/components/table-kit";

export const metadata = { title: "Compare players" };

export default function ComparePage({ searchParams }: PageProps<"/compare">) {
  return (
    <>
      <PageHeader title="Compare players"
        sub={`Up to ${MAX_COMPARE} players side by side: where they stand, how fast they grow, and their power over the same days.`} />
      <Suspense fallback={<><Placeholder className="h-10" /><Placeholder className="h-96" /></>}>
        <Comparison searchParams={searchParams} />
      </Suspense>
    </>
  );
}

type Row = {
  label: string; hint?: string;
  value: (p: Contender) => number | null;    // for picking the best; null = no reading
  show: (p: Contender) => React.ReactNode;
  better?: "high" | "low";
};

const signed = (n: number, digits = 0) => `${n >= 0 ? "+" : ""}${digits ? n.toFixed(digits) : fmt(Math.round(n))}`;
const troop = (t: TroopType | null) => (!t ? "–" : t.truegold ? `TG${t.tgLevel ?? ""}` : `T${t.tier ?? "?"}`);
const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

const ROWS: Row[] = [
  { label: "Power", better: "high", value: (p) => p.power, show: (p) => fmt(p.power) },
  { label: "Kingdom rank", hint: "among cities on the map", better: "low", value: (p) => p.kRank?.rank ?? null,
    show: (p) => (p.kRank ? `#${p.kRank.rank.toLocaleString()}` : "not on the map") },
  { label: "Town Center", better: "high", value: (p) => p.tc, show: (p) => p.tc ?? "–" },
  { label: "Kills", better: "high", value: (p) => p.kills, show: (p) => fmt(p.kills) },
  { label: "VIP", better: "high", value: (p) => p.vip, show: (p) => p.vip ?? "–" },
  { label: "Last 7 days", hint: "power gained", better: "high", value: (p) => p.growth.gain7,
    show: (p) => (p.growth.gain7 != null ? <Delta value={p.growth.gain7} /> : "–") },
  { label: "Last 30 days", hint: "power gained", better: "high", value: (p) => p.growth.gain30,
    show: (p) => (p.growth.gain30 != null ? <Delta value={p.growth.gain30} /> : "–") },
  { label: "Pace", hint: "average a day", better: "high", value: (p) => p.growth.perDay,
    show: (p) => (p.growth.perDay != null ? `${signed(p.growth.perDay)}/day` : "–") },
  { label: "Weekly growth", hint: "compounded, once we have a week", better: "high", value: (p) => p.growth.pctPerWeek,
    show: (p) => (p.growth.pctPerWeek != null ? `${signed(p.growth.pctPerWeek, 1)}%` : "–") },
  { label: "Growing", hint: "readings where power went up", better: "high",
    value: (p) => (p.growth.steps ? p.growth.upDays / p.growth.steps : null),
    show: (p) => (p.growth.steps ? `${p.growth.upDays} of ${p.growth.steps}` : "–") },
  { label: "TC upgrades seen", better: "high", value: (p) => p.growth.tcUps, show: (p) => p.growth.tcUps },
  { label: "Alliances", hint: "and switches", value: () => null,
    show: (p) => `${p.growth.alliances}${p.growth.switches ? ` · ${p.growth.switches} switch${p.growth.switches === 1 ? "" : "es"}` : ""}` },
  { label: "City moves", value: () => null, show: (p) => p.growth.cityMoves },
  { label: "Troops", hint: "infantry / cavalry / archer, members only", value: () => null,
    show: (p) => (p.troops ? `${troop(p.troops.infantry)} / ${troop(p.troops.cavalry)} / ${troop(p.troops.archer)}` : "–") },
  { label: "Heroes", hint: "in their lineup, members only", value: () => null, show: (p) => p.heroes ?? "–" },
  { label: "Tracked", value: () => null,
    show: (p) => (p.firstDate ? `${days(p.growth.span + 1)} since ${shortDate(p.firstDate)}` : "–") },
];

/** Index of the single best reading in a row, if at least two players have one and they differ. */
function best(row: Row, players: Contender[]): number | null {
  if (!row.better) return null;
  const vals = players.map(row.value);
  const known = vals.filter((v): v is number => v != null);
  if (known.length < 2 || new Set(known).size < 2) return null;
  const top = row.better === "high" ? Math.max(...known) : Math.min(...known);
  return vals.filter((v) => v === top).length === 1 ? vals.indexOf(top) : null;
}

async function Comparison({ searchParams }: { searchParams: PageProps<"/compare">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  const ids = parseIds(sp.ids);
  const { players, missing } = await getComparison(ids);
  const shown = players.map((p) => p.uid);
  const without = (uid: number) => {
    const rest = shown.filter((u) => u !== uid);
    return rest.length ? `/compare?ids=${rest.join(",")}` : "/compare";
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <ComparePicker ids={shown} max={MAX_COMPARE} />
        {players.length > 0 && (
          <span className="text-xs text-muted-foreground">{players.length} of {MAX_COMPARE} · best reading in each row is bold</span>
        )}
      </div>
      {missing.length > 0 && (
        <Note className="mb-4">No history for {missing.join(", ")}: we haven&apos;t seen {missing.length === 1 ? "that player" : "those players"} in any roster or lookup.</Note>
      )}
      {!players.length ? (
        <Empty card>
          Add players by name or ID above, or open a player&apos;s page and choose <span className="font-medium">Compare</span>.
          Works for members and recruits alike: anyone we&apos;ve tracked on the <Link className="underline underline-offset-2" href="/players">Players</Link> page.
        </Empty>
      ) : (
        <>
          <Section flush className="mb-4">
            <div className="overflow-x-auto">
              <Table className="table-fixed" style={{ minWidth: 120 + players.length * 136 }}>
                <colgroup>
                  <col className="w-30 sm:w-44" />
                  {players.map((p) => <col key={p.uid} />)}
                </colgroup>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={cn(TH, EDGE, "sticky left-0 z-10 bg-card")} />
                    {players.map((p, i) => (
                      <TableHead key={p.uid} className={cn(TH, "h-auto py-3 align-top")}>
                        <div className="flex items-start gap-2">
                          <i aria-hidden className="mt-3.5 h-0.5 w-3 flex-none rounded" style={{ background: `var(--cat-${i + 1})` }} />
                          <Link href={`/member/${p.uid}`} className="group flex min-w-0 flex-1 items-center gap-2 normal-case">
                            <Avatar src={p.avatar} name={p.name} size={32} />
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium tracking-normal text-foreground group-hover:underline">{p.name}</span>
                              <span className="block truncate text-[11px] font-normal tracking-normal">{p.where ?? "–"}</span>
                            </span>
                          </Link>
                          <Link href={without(p.uid)} scroll={false} aria-label={`Remove ${p.name}`}
                            className="-mt-0.5 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
                            <X className="size-3.5" />
                          </Link>
                        </div>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ROWS.map((row) => {
                    const b = best(row, players);
                    return (
                      <TableRow key={row.label}>
                        <TableCell className={cn(EDGE, "sticky left-0 z-10 bg-card align-top whitespace-normal")}>
                          <div className="font-medium">{row.label}</div>
                          {row.hint && <div className="text-[11px] leading-tight whitespace-normal text-muted-foreground">{row.hint}</div>}
                        </TableCell>
                        {players.map((p, i) => (
                          <TableCell key={p.uid} className={cn("align-top font-mono whitespace-normal tabular-nums",
                            i === b && "font-semibold")}>
                            {row.show(p)}
                          </TableCell>
                        ))}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </Section>
          <Section title="Power over time" description="Each player's readings on the same days; days without a change carry the last reading forward.">
            <PowerRace what="Player power" empty="The chart appears once we have two days of readings."
              series={players.map((p) => ({ key: `p${p.uid}`, label: p.name, points: p.series }))} />
          </Section>
        </>
      )}
    </>
  );
}
