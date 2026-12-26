import Link from "next/link";
import { ImagePlus, LogIn } from "lucide-react";
import { getBearTrap, AVG_RUNS, WAVES, type BearPlayer } from "@/lib/bear";
import { fmt } from "@/lib/format";
import { isOfficer, officerSetUp } from "@/lib/officer";
import { cn } from "@/lib/utils";
import { Empty, Note, Section, Stat, StatGrid } from "@/components/kit";
import { Avatar, MemberLink } from "@/components/Avatar";
import { Delta } from "@/components/Delta";
import { EDGE, NUM, STICKY, TH } from "@/components/table-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TabProps } from "./AllianceTabPage";

function Player({ p }: { p: BearPlayer }) {
  return (
    <div className="max-w-40 sm:max-w-56">
      {p.uid != null
        ? <MemberLink uid={p.uid} name={p.name} avatar={p.avatar} size={28} sub={!p.inAlliance ? "Not in the alliance now" : undefined} />
        : (
          <span className="flex min-w-0 items-center gap-2.5" title="Not matched to a member">
            <Avatar src={null} name={p.name} size={28} />
            <span className="min-w-0">
              <span className="block truncate font-medium">{p.name}</span>
              <span className="block text-xs text-warn">Unmatched name</span>
            </span>
          </span>
        )}
    </div>
  );
}

const Wave = ({ n }: { n: number | null }) =>
  n == null ? <span className="text-muted-foreground">–</span> : <Badge variant={n === 1 ? "good" : "muted"}>W{n}</Badge>;

/** Bear Trap damage, added from in-game screenshots (our alliances only). */
export async function BearTab({ alliance }: TabProps) {
  if (alliance.kind !== "tracked") return null;
  const b = await getBearTrap(alliance.tag);
  const officer = await isOfficer();
  const upload = `/${alliance.tag}/bear/upload`;
  const add = (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {officer
        ? <Button asChild className="h-10 px-4"><Link href={upload}><ImagePlus />Add a run</Link></Button>
        : officerSetUp() && <Button asChild variant="outline" className="h-10 px-4"><Link href={`/login?next=${encodeURIComponent(upload)}`} prefetch={false}><LogIn />Officers: add a run</Link></Button>}
      {officer && b && <Button asChild variant="ghost" className="h-10"><Link href={`${upload}?run=${b.runs[0].id}`}>Correct {b.runs[0].label}</Link></Button>}
    </div>
  );
  if (!b) return <>{add}<Empty card>No Bear Trap runs stored for [{alliance.tag}] yet. The game only shows these boards inside the alliance, so officers add them from screenshots.</Empty></>;

  const latest = b.runs[0];
  const prevSame = b.runs.slice(1).find((r) => r.trap === latest.trap);
  const onLatest = b.players.filter((p) => p.latestRank != null);
  const waveRows = b.players.filter((p) => p.wave != null).sort((a, z) => a.wave! - z.wave! || z.avg! - a.avg!);

  return (
    <>
      {add}
      <Note>Officers add runs from screenshots, because the game only shows these boards inside the alliance. Waves are a suggestion: current members split into {WAVES} equal groups by their average damage over their last {AVG_RUNS} runs.</Note>

      <StatGrid cols={4}>
        <Stat label="Latest run" value={latest.label} foot={`${b.runCount} run${b.runCount === 1 ? "" : "s"} stored`} />
        <Stat label="Total damage" value={fmt(latest.total)}
          foot={prevSame ? <><Delta value={latest.total - prevSame.total} /> vs {prevSame.label}</> : "First run on this trap"} />
        <Stat label="Players" value={latest.players}
          foot={prevSame ? <><Delta value={latest.players - prevSame.players} format={String} /> vs {prevSame.label}</> : undefined} />
        <Stat label="Missed latest" value={b.missed.length} foot="Members on an earlier run" />
      </StatGrid>

      <Section title={`Damage ranking · ${latest.label}`} flush
        description={latest.unmatched ? `${latest.unmatched} name${latest.unmatched === 1 ? "" : "s"} couldn't be matched to a member. An officer can correct ${latest.unmatched === 1 ? "it" : "them"}.` : undefined}>
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(TH, NUM, "w-10")}>#</TableHead>
              <TableHead className={TH}>Member</TableHead>
              <TableHead className={cn(TH, NUM)}>Damage</TableHead>
              <TableHead className={cn(TH, NUM, "hidden sm:table-cell")} title={`Change vs their previous Trap ${latest.trap} run`}>Change</TableHead>
              <TableHead className={cn(TH, NUM, "hidden md:table-cell")}>Power</TableHead>
              <TableHead className={TH}>Wave</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {onLatest.map((p) => (
              <TableRow key={p.uid ?? p.name} className="hover:bg-well">
                <TableCell className={cn(NUM, "text-muted-foreground")}>{p.latestRank}</TableCell>
                <TableCell><Player p={p} /></TableCell>
                <TableCell className={NUM}>{fmt(p.damage[0])}</TableCell>
                <TableCell className={cn(NUM, "hidden sm:table-cell")}><Delta value={p.change} /></TableCell>
                <TableCell className={cn(NUM, "hidden md:table-cell")}>{fmt(p.power)}</TableCell>
                <TableCell><Wave n={p.wave} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      {b.missed.length > 0 && (
        <Section title="Missed the latest run" description="Current members who are on an earlier run shown below but not on this one.">
          <div className="flex flex-wrap gap-x-5 gap-y-3">
            {b.missed.map((p) => <Player key={p.uid ?? p.name} p={p} />)}
          </div>
        </Section>
      )}

      <Section title="Suggested waves & history" flush
        description={`Ordered by wave, then average. Members with no Bear Trap damage on file aren't placed; add them by hand.`}>
        <div className="overflow-x-auto">
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, STICKY)}>Member</TableHead>
                <TableHead className={TH}>Wave</TableHead>
                <TableHead className={cn(TH, NUM)} title={`Average of their last ${AVG_RUNS} runs`}>Avg</TableHead>
                <TableHead className={cn(TH, NUM, "hidden sm:table-cell")}>Best</TableHead>
                <TableHead className={cn(TH, NUM, "hidden sm:table-cell")} title="Runs shown that they're on">Runs</TableHead>
                {b.runs.map((r, i) => (
                  <TableHead key={r.id} className={cn(TH, NUM, "whitespace-nowrap", i > 0 && "hidden lg:table-cell")}>{r.label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {waveRows.map((p, i) => (
                <TableRow key={p.uid ?? p.name}
                  className={cn("group/row hover:bg-well", i > 0 && waveRows[i - 1].wave !== p.wave && "border-t-2 border-t-foreground/15")}>
                  <TableCell className={STICKY}><Player p={p} /></TableCell>
                  <TableCell><Wave n={p.wave} /></TableCell>
                  <TableCell className={NUM}>{fmt(p.avg)}</TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}>{fmt(p.best)}</TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}>{p.joined}/{b.runs.length}</TableCell>
                  {p.damage.map((x, j) => (
                    <TableCell key={b.runs[j].id} className={cn(NUM, j > 0 && "hidden lg:table-cell", x == null && "text-muted-foreground")}>{fmt(x)}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>
    </>
  );
}
