// "Gear focus" audit on the Readiness tab: members whose gear XP or forgehammers sit in a hero's
// off pieces (helmet/boots for infantry, chest/gloves for cavalry and archers) ahead of the pieces
// that matter, so they know what to reforge or rebalance.
import type { ReadinessRow } from "@/lib/readiness";
import { issueText } from "@/lib/gearFocus";
import { cn } from "@/lib/utils";
import { Section } from "./kit";
import { MemberLink } from "./Avatar";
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
      Gear XP and forgehammers belong on two pieces per hero. {FOCUS_RULE}{" "}
      {flagged.length
        ? <>{flagged.length} of {rows.length} members have an off piece ahead of a focus piece: candidates to reforge or move investment.</>
        : <>Every profiled member has their focus pieces ahead.</>}
    </>}>
      {flagged.length > 0 && (
        <ShowMore rows={flagged.length} noun="members" wide={15}>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={TH}>Member</TableHead>
                <TableHead className={cn(TH, NUM)} title="Share of enhancement levels on focus pieces">XP focus</TableHead>
                <TableHead className={cn(TH, NUM)} title="Share of mastery levels on focus pieces">Forge focus</TableHead>
                <TableHead className={TH}>Ahead of where it should be</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {flagged.map((r) => (
                <TableRow key={r.uid}>
                  <TableCell className="align-top">
                    <MemberLink uid={r.uid} name={r.name} avatar={r.avatar} size={28} sub={r.rank != null ? `R${r.rank}` : undefined} />
                  </TableCell>
                  <TableCell className={cn(NUM, "align-top font-mono", tone(r.gear.enhFocus))}>{pct(r.gear.enhFocus)}</TableCell>
                  <TableCell className={cn(NUM, "align-top font-mono", tone(r.gear.refineFocus))}>{pct(r.gear.refineFocus)}</TableCell>
                  <TableCell className="align-top text-[13px] whitespace-normal">
                    <ul className="grid gap-0.5">
                      {r.gear.issues.slice(0, 3).map((i) => (
                        <li key={`${i.hero}-${i.off.slot}`}>
                          <span className="font-medium">{i.hero}</span>{" "}
                          <span className="text-muted-foreground">({i.troop})</span>: {issueText(i)}
                        </li>
                      ))}
                      {r.gear.issues.length > 3 && <li className="text-muted-foreground">and {r.gear.issues.length - 3} more</li>}
                    </ul>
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
