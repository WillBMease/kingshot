// "Gear focus" audit on the Readiness tab: members whose gear XP or forgehammers sit in a hero's
// off pieces (helmet/boots for infantry, chest/gloves for cavalry and archers) ahead of the pieces
// that matter, so they know what to reforge or rebalance.
import type { ReadinessRow } from "@/lib/readiness";
import { cn } from "@/lib/utils";
import { Section } from "./kit";
import { MemberLink } from "./Avatar";
import { GearLegend, HeroGearStrip } from "./HeroCard";
import { CopyButton } from "./CopyButton";
import { fixMessage } from "@/lib/gearFocus";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, TH } from "./table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v)}%`);
const tone = (v: number | null) => (v == null ? "" : v >= 90 ? "text-good" : v < 70 ? "text-bad" : "");

export const FOCUS_RULE = "Infantry: chest and gloves. Cavalry and archers: helmet and boots.";

export function GearFocusSection({ rows }: { rows: ReadinessRow[] }) {
  const flagged = rows.filter((r) => r.gear.issues.length)
    .sort((a, b) => b.gear.issues.length - a.gear.issues.length
      || (a.gear.refineFocus ?? 100) - (b.gear.refineFocus ?? 100)
      || (a.gear.enhFocus ?? 100) - (b.gear.enhFocus ?? 100));
  return (
    <Section title="Gear focus" flush description={<>
      Gear XP and forgehammers should go into each hero&apos;s two main pieces. {FOCUS_RULE}{" "}
      {flagged.length
        ? <>{flagged.length} of {rows.length} members have heroes to rebalance: upgrade the main pieces to the levels shown before putting more into the others.</>
        : <>Every profiled member has their main pieces ahead.</>}
      {flagged.length > 0 && <GearLegend className="mt-2.5" />}
    </>}>
      {flagged.length > 0 && (
        <ShowMore rows={flagged.length} noun="members" wide={15}>
          <Table className={cn(EDGE, "max-md:block max-md:[&_tbody]:block")}>
            <TableHeader className="max-md:hidden">
              <TableRow className="hover:bg-transparent">
                <TableHead className={TH}>Member</TableHead>
                <TableHead className={cn(TH, NUM)} title="Share of enhancement levels on the main pieces">XP on main</TableHead>
                <TableHead className={cn(TH, NUM)} title="Share of mastery levels on the main pieces">Forge on main</TableHead>
                <TableHead className={TH}>What to fix</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {flagged.map((r) => (
                <TableRow key={r.uid} className="max-md:grid max-md:grid-cols-[1fr_auto_auto] max-md:items-center">
                  <TableCell className="align-top">
                    <MemberLink uid={r.uid} name={r.name} avatar={r.avatar} size={28} sub={r.rank != null ? `R${r.rank}` : undefined} />
                    <CopyButton text={fixMessage(r.gearHeroes) ?? ""} label="Copy message" className="mt-2 max-md:hidden" />
                  </TableCell>
                  <TableCell className={cn(NUM, "align-top font-mono", tone(r.gear.enhFocus))}><span className="mr-1 font-sans text-[11px] text-muted-foreground md:hidden">XP</span>{pct(r.gear.enhFocus)}</TableCell>
                  <TableCell className={cn(NUM, "align-top font-mono", tone(r.gear.refineFocus))}><span className="mr-1 font-sans text-[11px] text-muted-foreground md:hidden">Forge</span>{pct(r.gear.refineFocus)}</TableCell>
                  <TableCell className="w-full align-top whitespace-normal max-md:col-span-3 max-md:pt-0">
                    <div className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(21rem,1fr))]">
                      {r.gearHeroes.map((h) => <HeroGearStrip key={h.id} h={h} />)}
                    </div>
                    <CopyButton text={fixMessage(r.gearHeroes) ?? ""} label="Copy message for this player" className="mt-2 md:hidden" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ShowMore>
      )}
    </Section>
  );
}
