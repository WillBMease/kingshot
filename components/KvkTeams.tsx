// Officers only: ways to line up on battle day, who to bring into [IXO], and who of ours to protect.
import { HOME } from "@/lib/config";
import { fmt } from "@/lib/format";
import { getFighters, type KvkFighter } from "@/lib/kvkFighters";
import { softTargets } from "@/lib/kvkTargets";
import { ALLIANCE_SIZE, JOINERS, LEADERS, SEATS, teamOptions } from "@/lib/kvkTeams";
import { cn } from "@/lib/utils";
import { MemberLink } from "./Avatar";
import { CopyButton } from "./CopyButton";
import { Empty, Section, Subhead } from "./kit";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, STICKY, TH } from "./table-kit";
import { Badge } from "./ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

function People({ rows, last, note }: { rows: KvkFighter[] | { uid: number; name: string; avatar: string | null; abbr: string; power: number; score: number; quiet: boolean | null }[]; last?: (i: number) => number; note?: string }) {
  return (
    <ShowMore rows={rows.length} noun="players">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(TH, STICKY)}>Player</TableHead><TableHead className={cn(TH, "text-right")}>Power</TableHead><TableHead className={cn(TH, "text-right")}>Score</TableHead>
            {last && <TableHead className={cn(TH, "text-right")}>{note}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((f, i) => (
            <TableRow key={f.uid} className="group/row border-grid hover:bg-well">
              <TableCell className={cn(STICKY, "max-w-40 sm:max-w-56")}><MemberLink uid={f.uid} name={f.name} avatar={f.avatar} size={24} sub={`[${f.abbr}]${f.quiet ? " · quiet for 3 days" : ""}`} /></TableCell>
              <TableCell className={NUM}>{fmt(f.power)}</TableCell><TableCell className={NUM}>{Math.round(f.score)}</TableCell>
              {last && <TableCell className={NUM}>#{last(i)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ShowMore>
  );
}

export async function TeamsSection({ opponent }: { opponent: number }) {
  const f = await getFighters(opponent), t = f && teamOptions(f.list, HOME.aid);
  if (!t) return <Section title="Teaming up"><Empty>Both kingdoms&apos; rosters are needed for this. They&apos;re collected once a day.</Empty></Section>;
  const exposed = softTargets(f.list.filter((x) => x.ours)).slice(0, 25);
  return (
    <>
      <Section flush title="Teaming up" description={<>Alliances often gather their best {ALLIANCE_SIZE} in one alliance for the battle. This compares the first {SEATS} places ({LEADERS} leaders, {JOINERS} joiners) of each way we could line up with what they could bring.</>}>
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(TH, STICKY)}>If we send</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Leaders</TableHead><TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Joiners</TableHead>
              {t.theirs.map((e) => <TableHead key={e.key} className={cn(TH, "text-center whitespace-normal")} title={`Leaders ${Math.round(e.leaders)}, joiners ${Math.round(e.joiners)}`}>vs {e.label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {t.ours.map((o) => (
              <TableRow key={o.key} className="border-grid">
                <TableCell className={cn(STICKY, "max-w-40 whitespace-normal sm:max-w-none")}>{o.label}{o.moves > 0 && <span className="block text-xs text-muted-foreground">{o.moves} players move</span>}</TableCell>
                <TableCell className={cn(NUM, "hidden sm:table-cell")}>{Math.round(o.leaders)}</TableCell><TableCell className={cn(NUM, "hidden sm:table-cell")}>{Math.round(o.joiners)}</TableCell>
                {o.against.map((a, i) => <TableCell key={t.theirs[i].key} className="text-center"><Badge className="font-mono" variant={a.ahead / a.of >= 0.6 ? "good" : a.ahead / a.of <= 0.4 ? "bad" : "warn"}>{a.ahead}<span className="max-sm:hidden">of {a.of}</span></Badge></TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="px-(--card-spacing) py-3 text-xs text-muted-foreground">
          In how many of the first {SEATS} places ours is stronger. Ours leaves out anyone quiet for three days, theirs doesn&apos;t.
          {t.second && <> If the best of our others move, {t.second.label.replace(" without them", "")} would have {Math.round(t.second.leaders)} and {Math.round(t.second.joiners)} left for a second team.</>}
        </p>
      </Section>
      {t.bring.length > 0 && (
        <Section title={<>Who would strengthen [{HOME.tag}]</>} description={<>{t.bring.length} active players from our other alliances would make [{HOME.tag}]&apos;s first {SEATS}. Next to them, who could swap out for the day: quiet members first, then the weakest.</>}>
          <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
            <div><Subhead>Bring in</Subhead><People rows={t.bring} last={(i) => t.bring[i].rank} note={`In [${HOME.tag}]`} /></div>
            <div><Subhead>Could swap out</Subhead><People rows={t.spare} /></div>
          </div>
          <CopyButton className="mt-3 h-9 px-3" label="Copy the list for officers" text={t.bring.map((b) => `[${b.abbr}] ${b.name} ${fmt(b.power)}, score ${Math.round(b.score)}`).join("\n")} />
        </Section>
      )}
      {exposed.length > 0 && (
        <Section title="Who of ours needs protecting" description="High power but weak in a fight, so they're worth the most points to an attacker. Ask them to shield all day, or to send their troops into a garrison.">
          <People rows={exposed} />
        </Section>
      )}
    </>
  );
}
