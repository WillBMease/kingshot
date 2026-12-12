// Kingdom page: combat strength of the top alliances side by side (troops, governor gear, charms, hero
// gear), averaged over each alliance's core members. The best value in each column is marked.
import Link from "next/link";
import { CORE, getCombatComparison, type CombatRow } from "@/lib/combat";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Empty, Section } from "@/components/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";

const pctText = (f: number) => `${Math.round(f * 100)}%`;

/** Marks the best value in a column: bold, with a screen-reader note. */
function Best({ on, children }: { on: boolean; children: React.ReactNode }) {
  return on ? <span className="font-semibold text-good">{children}<span className="sr-only"> (best)</span></span> : <>{children}</>;
}

export async function CombatCompare() {
  const rows = await getCombatComparison();
  const desc = <>
    Averages over each alliance&apos;s {CORE} strongest members by power, from yesterday&apos;s full profiles. Governor gear and
    charms are real where visible, last-seen or estimated where hidden (<span className="font-mono">~</span> when most are estimates).
    Hero gear is the arena defense lineup. Green marks the best in each column; open an alliance for its members.
  </>;
  if (rows.length < 2) return <Section title="Combat strength" description={desc}><Empty>Full profiles of the top alliances are collected with the daily snapshot.</Empty></Section>;

  const max = (f: (r: CombatRow) => number | null) => Math.max(...rows.map((r) => f(r) ?? -Infinity));
  const best = {
    core: max((r) => r.coreTop), tg: max((r) => r.troop.tgShare), gov: max((r) => r.gov.step), charm: max((r) => r.charm.avg),
    excl: max((r) => r.excl), enh: max((r) => r.enh), red: max((r) => r.red),
  };
  const is = (v: number | null, b: number) => v != null && v === b && b > 0;

  return (
    <Section flush title="Combat strength" description={desc}>
      <ShowMore rows={rows.length} noun="alliances" wide={15}>
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(TH, "sticky left-0 z-10 bg-card")}>Alliance</TableHead>
              <TableHead className={cn(TH, "text-right")} title={`Combined power of the ${CORE} strongest members`}>Core power</TableHead>
              <TableHead className={cn(TH, "text-right")} title="Best troop of the middle core member, and the share with Truegold troops">Troops</TableHead>
              <TableHead className={TH} title="Average governor gear piece">Gov gear</TableHead>
              <TableHead className={cn(TH, "text-right")} title="Average charm level">Charms</TableHead>
              <TableHead className={cn(TH, "hidden text-right md:table-cell")} title="Average exclusive gear level, defense lineup">Excl. gear</TableHead>
              <TableHead className={cn(TH, "hidden text-right md:table-cell")} title="Average hero gear enhancement, defense lineup">Hero gear</TableHead>
              <TableHead className={cn(TH, "hidden text-right lg:table-cell")} title="Red hero gear pieces across the core">Red</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const bg = r.home ? "bg-brand-soft" : r.ours ? "bg-well" : "bg-card";
              return (
                <TableRow key={r.key} className={cn("border-grid", r.home && "bg-brand-soft hover:bg-brand-soft", r.ours && !r.home && "bg-well hover:bg-well")}>
                  <TableCell className={cn("sticky left-0 z-10 max-w-[10rem] sm:max-w-[16rem]", bg)}>
                    <Link href={r.href} className="block truncate hover:underline hover:underline-offset-2">
                      <span className="font-mono text-xs font-semibold">[{r.abbr ?? "?"}]</span> {r.name}
                    </Link>
                  </TableCell>
                  <TableCell className={NUM}><Best on={is(r.coreTop, best.core)}>{fmt(r.coreTop)}</Best></TableCell>
                  <TableCell className={NUM}>
                    <span className="font-semibold">{r.troop.median}</span>{" "}
                    <span className="text-xs text-muted-foreground"><Best on={is(r.troop.tgShare, best.tg)}>{pctText(r.troop.tgShare)} TG</Best></span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap" title={r.gov.estShare ? `${pctText(r.gov.estShare)} of these are estimates` : undefined}>
                    <Best on={is(r.gov.step, best.gov)}>
                      <span className={cn(r.gov.estShare > 0.5 && "text-muted-foreground")}>{r.gov.estShare > 0.5 ? "~" : ""}{r.gov.label ?? "–"}</span>
                    </Best>
                  </TableCell>
                  <TableCell className={NUM} title={r.charm.estShare ? `${pctText(r.charm.estShare)} of these are estimates` : undefined}>
                    <Best on={is(r.charm.avg, best.charm)}>{r.charm.avg != null ? `${r.charm.estShare > 0.5 ? "~" : ""}Lv ${r.charm.avg.toFixed(1)}` : "–"}</Best>
                  </TableCell>
                  <TableCell className={cn(NUM, "hidden md:table-cell")}><Best on={is(r.excl, best.excl)}>{r.excl != null ? r.excl.toFixed(1) : "–"}</Best></TableCell>
                  <TableCell className={cn(NUM, "hidden md:table-cell")}><Best on={is(r.enh, best.enh)}>{r.enh != null ? `+${r.enh.toFixed(0)}` : "–"}</Best></TableCell>
                  <TableCell className={cn(NUM, "hidden lg:table-cell")}><Best on={is(r.red, best.red)}>{r.red}</Best></TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ShowMore>
    </Section>
  );
}
