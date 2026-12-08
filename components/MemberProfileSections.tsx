import type { MemberProfile } from "@/lib/readiness";
import Link from "next/link";
import { avatarSrc, fmt, when } from "@/lib/format";
import { gearSummary, troopLabel, type TroopType } from "@/lib/profile";
import { cn } from "@/lib/utils";
import { Columns, Section, Subhead } from "./kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { HeroCard, RARITY, rarityOf } from "./HeroCard";
import type { Hero } from "@/lib/profile";
import { Avatar } from "./Avatar";
import { Arrow } from "./Delta";
import { auditLineup } from "@/lib/gearFocus";
import { EDGE, NUM, TH } from "./table-kit";


const troop = (t: TroopType | null) =>
  !t ? "–" : t.truegold ? `Truegold ${t.tgLevel ?? ""}`.trim() : `Tier ${t.tier ?? "?"}`;

export function MemberProfileSections({ p }: { p: MemberProfile }) {
  const g = gearSummary(p.heroes);
  const focus = auditLineup(p.heroes);
  const facts: [string, React.ReactNode][] = [
    ["Best troops", troopLabel(p.troops)],
    ["Infantry", troop(p.troops?.infantry ?? null)],
    ["Cavalry", troop(p.troops?.cavalry ?? null)],
    ["Archers", troop(p.troops?.archer ?? null)],
    ["VIP", p.vip ?? "–"],
    ["City", p.coords ? <Link href={`/map?uid=${p.uid}`} className="hover:underline hover:underline-offset-2">X {p.coords[0]}, Y {p.coords[1]}</Link> : "–"],
    ["Shield", p.shieldUntil && Date.parse(p.shieldUntil) > Date.parse(p.takenAt) ? `until ${when(p.shieldUntil)}` : "none seen"],
  ];
  return (
    <>
      <Section
        title="Arena defense heroes"
        description={<>
          Average enhancement +{g.avgEnh?.toFixed(0) ?? "–"} · average mastery {g.avgRefine?.toFixed(1) ?? "–"} ·
          average exclusive Lv {g.avgExcl?.toFixed(1) ?? "–"}. Hover a piece for details.
          {" "}<span className="whitespace-nowrap"><i aria-hidden className="mr-1 inline-block size-1.5 rounded-full bg-foreground align-middle" />focus piece</span>
          {" "}(infantry: chest and gloves; cavalry and archers: helmet and boots)
          {focus.issues.length > 0 && <>; <span className="font-mono font-bold text-warn">!</span> marks an off piece ahead of one</>}.
        </>}
        action={<RarityCounts heroes={p.heroes} />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {p.heroes.map((h) => <HeroCard key={h.id} h={h} />)}
        </div>
        {focus.issues.length > 0 && (
          <div className="mt-3 rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-[13px]">
            <span className="font-medium">Gear focus:</span>{" "}
            {Math.round(focus.enhFocus ?? 0)}% of gear XP and {Math.round(focus.refineFocus ?? 0)}% of forgehammer levels sit on focus pieces.{" "}
            {new Set(focus.issues.map((i) => i.hero)).size} of {p.heroes.length} heroes have an off piece (<span className="font-mono font-bold text-warn">!</span>) ahead of a focus piece; hover a piece for details.
          </div>
        )}
      </Section>

      <Columns>
        <Section title="Kingdom leaderboards" flush>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow>
                <TableHead className={TH}>Board</TableHead>
                <TableHead className={cn(TH, "text-right")}>Value</TableHead>
                <TableHead className={cn(TH, "text-right")}>Kingdom rank</TableHead>
                <TableHead className={cn(TH, "text-right")}>Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.boards.map((b) => (
                <TableRow key={b.type}>
                  <TableCell>{b.name}</TableCell>
                  <TableCell className={NUM}>{b.label ?? fmt(b.value)}</TableCell>
                  <TableCell className={NUM}>{b.rank ? `#${b.rank}` : "–"}</TableCell>
                  <TableCell className={NUM}>
                    {b.was != null && b.rank != null && b.was !== b.rank
                      ? <span className={b.rank < b.was ? "text-good" : "text-bad"}><Arrow up={b.rank < b.was} />{Math.abs(b.was - b.rank)}</span>
                      : <span className="text-muted-foreground">–</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Section title="Troops & governor">
          <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
            {facts.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-[11px] tracking-wider text-muted-foreground uppercase">{label}</dt>
                <dd className="mt-0.5 font-mono text-[15px] font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <Subhead>Governor gear</Subhead>
          {p.govGearHidden || !p.govGear ? (
            <p className="text-muted-foreground">This player hides their governor gear in game.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className={TH}>Slot</TableHead>
                  <TableHead className={TH}>Piece</TableHead>
                  <TableHead className={TH}>Tier</TableHead>
                  <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Stars</TableHead>
                  <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Level</TableHead>
                  <TableHead className={cn(TH, "text-right")}>Score</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {p.govGear.map((i) => (
                  <TableRow key={i.slot}>
                    <TableCell>{i.slot}</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <Avatar src={avatarSrc(i.icon)} name={i.name} size={22} />
                        <span className="max-w-[9rem] truncate">{i.name}</span>
                      </span>
                    </TableCell>
                    <TableCell>{i.tier ?? "–"}</TableCell>
                    <TableCell className={cn(NUM, "hidden sm:table-cell")}>{i.star ?? "–"}</TableCell>
                    <TableCell className={cn(NUM, "hidden sm:table-cell")}>{i.level ?? "–"}</TableCell>
                    <TableCell className={NUM}>{fmt(i.score)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      </Columns>

    </>
  );
}

/** How many of the lineup's gear pieces are each color, best first. */
function RarityCounts({ heroes }: { heroes: Hero[] }) {
  const counts = new Map<keyof typeof RARITY, number>();
  for (const p of heroes.flatMap((h) => h.gear)) counts.set(rarityOf(p), (counts.get(rarityOf(p)) ?? 0) + 1);
  return (
    <div className="flex flex-wrap gap-2.5 text-xs text-muted-foreground">
      {(Object.keys(RARITY) as (keyof typeof RARITY)[]).filter((k) => counts.get(k)).map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: RARITY[k].color }} aria-hidden />
          <span className="font-mono text-foreground">{counts.get(k)}</span> {RARITY[k].label}
        </span>
      ))}
    </div>
  );
}
