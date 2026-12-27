// Sections of /kvk/scout: one player's targets and dangers, a line per enemy alliance, and players whose
// power flatters them.
import Link from "next/link";
import { fmt } from "@/lib/format";
import type { KvkFighter, KvkSide } from "@/lib/kvkFighters";
import { hunt, reports, softTargets } from "@/lib/kvkTargets";
import { cn } from "@/lib/utils";
import { MemberLink } from "./Avatar";
import { Section, Subhead } from "./kit";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, STICKY, TH } from "./table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

function FoeTable({ rows, quiet }: { rows: KvkFighter[]; quiet?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={cn(TH, STICKY)}>Player</TableHead>
          <TableHead className={cn(TH, "text-right")}>Power</TableHead>
          <TableHead className={cn(TH, "text-right")}>Score</TableHead>
          <TableHead className={cn(TH, "text-right")}>TC</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((f) => (
          <TableRow key={f.uid} className="group/row border-grid hover:bg-well">
            <TableCell className={cn(STICKY, "max-w-40 sm:max-w-56")}><MemberLink uid={f.uid} name={f.name} avatar={f.avatar} size={24} sub={`[${f.abbr}]${quiet && f.quiet ? " · quiet for 3 days" : !quiet && (f.killsWeek ?? 0) >= 100_000 ? ` · ${fmt(f.killsWeek)} kills this week` : ""}`} /></TableCell>
            <TableCell className={NUM}>{fmt(f.power)}</TableCell>
            <TableCell className={NUM}>{Math.round(f.score)}</TableCell>
            <TableCell className={NUM}>{f.tc ?? "–"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function HuntResult({ me, all }: { me: KvkFighter; all: KvkFighter[] }) {
  const h = hunt(me, all);
  if (!h) return <p className="mt-3 text-[13px] text-muted-foreground">We don&apos;t have a Town Center level or gear for {me.name} yet, so there&apos;s nothing to compare.</p>;
  return (
    <div className="mt-4">
      <p className="text-[13px]">
        <strong>{me.name}</strong> <span className="text-muted-foreground">[{me.abbr}]</span> scores <strong>{Math.round(me.score)}</strong> at Town Center {me.tc}. Of the {h.inRange} players in range on the other side, {me.ours ? "you should beat" : "they should beat"} {h.beatable}, {h.even} are close, and {h.inRange - h.beatable - h.even} are clearly stronger.
      </p>
      <div className="mt-4 grid gap-x-8 gap-y-6 lg:grid-cols-2">
        <div>
          <Subhead>Good targets, biggest first</Subhead>
          {h.targets.length ? <FoeTable rows={h.targets} quiet /> : <p className="text-[13px] text-muted-foreground">Nobody in range is clearly weaker. Join rallies instead of attacking alone.</p>}
        </div>
        <div>
          <Subhead>Stay away from</Subhead>
          {h.danger.length ? <FoeTable rows={h.danger} /> : <p className="text-[13px] text-muted-foreground">Nobody in range is clearly stronger.</p>}
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">A target is someone at least a quarter weaker by power, troops, hero gear and governor gear together. Reinforcements, buffs and troop mix can turn any of these around, so scout first.</p>
    </div>
  );
}

export function ReportsSection({ sides, foes, opponent, fought }: { sides: KvkSide[]; foes: KvkFighter[]; opponent: number; fought: number }) {
  const rows = reports(sides, foes, fought);
  if (!rows.length) return null;
  return (
    <Section flush title="Alliance by alliance" description={<>What to expect from #{opponent}&apos;s top alliances: their likely rally leaders, how many are active, and how many have been fighting.</>}>
      <ShowMore rows={rows.length} noun="alliances" wide={15}>
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(TH, STICKY)}>Alliance</TableHead>
              <TableHead className={TH}>Likely rally leaders</TableHead>
              <TableHead className={cn(TH, "text-right")} title="Members whose power or kills moved in the last three days">Active</TableHead>
              <TableHead className={cn(TH, "text-right")}>Fought</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title="The middle member's Town Center level">Usual TC</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title="High power, weak in a fight">Soft targets</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.aid} className="border-grid">
                <TableCell className={cn(STICKY, "font-mono text-xs font-semibold")}><Link href={`/kingdom/${r.aid}/readiness`} className="hover:underline hover:underline-offset-2">[{r.abbr}]</Link></TableCell>
                <TableCell className="min-w-52 whitespace-normal text-[13px]">
                  {r.fighters.slice(0, 4).map((f, i) => <span key={f.uid}>{i > 0 && ", "}<Link href={`/member/${f.uid}`} className="hover:underline hover:underline-offset-2">{f.name}</Link> <span className="font-mono text-xs text-muted-foreground">{Math.round(f.score)}</span></span>)}
                </TableCell>
                <TableCell className={NUM}>{r.active != null ? `${Math.round(r.active * 100)}%` : "–"}</TableCell>
                <TableCell className={NUM}>{r.fought}</TableCell>
                <TableCell className={cn(NUM, "hidden sm:table-cell")}>{r.tc ?? "–"}</TableCell>
                <TableCell className={cn(NUM, "hidden sm:table-cell")}>{r.soft}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ShowMore>
    </Section>
  );
}

export function SoftSection({ foes }: { foes: KvkFighter[] }) {
  const rows = softTargets(foes).slice(0, 30);
  if (!rows.length) return null;
  return (
    <Section flush title="Softer than they look" description="Players who rank far higher by power than by what they'd bring to a fight, which usually means more of it sits in buildings and research than in troops and gear.">
      <ShowMore rows={rows.length} noun="players">
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(TH, STICKY)}>Player</TableHead>
              <TableHead className={cn(TH, "text-right")}>Power</TableHead>
              <TableHead className={cn(TH, "text-right")}>Score</TableHead>
              <TableHead className={cn(TH, "text-right")}>TC</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title="Their place in the kingdom's top alliances by power">Power #</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title="Their place by fight score">Fight #</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((f) => (
              <TableRow key={f.uid} className="group/row border-grid hover:bg-well">
                <TableCell className={cn(STICKY, "max-w-40 sm:max-w-64")}><MemberLink uid={f.uid} name={f.name} avatar={f.avatar} size={28} sub={`[${f.abbr}]`} /></TableCell>
                <TableCell className={NUM}>{fmt(f.power)}</TableCell>
                <TableCell className={NUM}>{Math.round(f.score)}</TableCell>
                <TableCell className={NUM}>{f.tc ?? "–"}</TableCell>
                <TableCell className={cn(NUM, "hidden sm:table-cell")}>{f.byPower}</TableCell>
                <TableCell className={cn(NUM, "hidden sm:table-cell")}>{f.byScore}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ShowMore>
    </Section>
  );
}
