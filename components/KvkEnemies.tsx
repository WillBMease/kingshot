// "Enemies to watch" on the KvK pages: the opponent's strongest rally leaders, or before there's an
// opponent, the strongest players of the kingdoms we'll most likely meet.
import Link from "next/link";
import { HOME } from "@/lib/config";
import { fmt } from "@/lib/format";
import { getLikelyEnemies, type LikelyEnemy } from "@/lib/kvkEnemies";
import { getMatchup } from "@/lib/kvkMatchup";
import { cn } from "@/lib/utils";
import { Avatar, MemberLink } from "./Avatar";
import { Empty, Section, Subhead } from "./kit";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, STICKY, TH } from "./table-kit";
import { Badge } from "./ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const place = (above: number, ours: number) => (above === 0 ? `Above all of us` : above >= ours ? `Below all of us` : `Our #${above + 1}`);

function LikelyPlayer({ p }: { p: LikelyEnemy }) {
  if (p.uid != null && p.known) return <MemberLink uid={p.uid} name={p.name} avatar={p.avatar} size={28} sub={p.abbr ? `[${p.abbr}]` : undefined} />;
  return <span className="flex min-w-0 items-center gap-2.5"><Avatar src={p.avatar} name={p.name} size={28} /><span className="truncate font-medium">{p.name}</span></span>;
}

export async function EnemiesSection({ opponent }: { opponent: number | null }) {
  if (opponent != null) {
    const m = await getMatchup(opponent);
    const e = m && { rows: m.enemies, of: m.players.them, ours: m.ours };
    if (e?.rows.length) return (
      <Section flush title="Enemies to watch"
        description={<>Kingdom #{opponent}&apos;s strongest players out of {e.of} in its top alliances, by power, troops, hero gear and governor
          gear together. A score of 50 is our middle member and 100 the average of our ten strongest; &ldquo;Vs [{HOME.tag}]&rdquo; is where they&apos;d rank among us.</>}>
        <ShowMore rows={e.rows.length} noun="players" wide={15}>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, STICKY)}>Player</TableHead>
                <TableHead className={cn(TH, NUM)}>Power</TableHead>
                <TableHead className={cn(TH, NUM)}>Score</TableHead>
                <TableHead className={cn(TH, NUM, "hidden sm:table-cell")} title="Power gained over about a week">7d gain</TableHead>
                <TableHead className={cn(TH, "hidden sm:table-cell")}>Troops</TableHead>
                <TableHead className={TH}>Vs [{HOME.tag}]</TableHead>
                <TableHead className={cn(TH, "hidden md:table-cell")} title="Their arena defense lineup, with exclusive gear level">Heroes</TableHead>
                <TableHead className={cn(TH, NUM, "hidden sm:table-cell")} title="Rank in their kingdom by kills">Kills #</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {e.rows.map((r) => (
                <TableRow key={r.uid} className="group/row border-grid hover:bg-well">
                  <TableCell className={cn(STICKY, "max-w-36 sm:max-w-56")}><MemberLink uid={r.uid} name={r.name} avatar={r.avatar} size={28} sub={r.abbr ? `[${r.abbr}]` : undefined} /></TableCell>
                  <TableCell className={NUM}>{fmt(r.power)}</TableCell>
                  <TableCell className={NUM}>{r.score != null ? Math.round(r.score) : "–"}</TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}>{r.gain7 != null ? `${r.gain7 >= 0 ? "+" : "−"}${fmt(Math.abs(r.gain7))}` : "–"}</TableCell>
                  <TableCell className="hidden font-mono text-xs font-semibold sm:table-cell">{r.troop}</TableCell>
                  <TableCell><Badge variant={r.above === 0 ? "bad" : r.above < 5 ? "warn" : "muted"}>{place(r.above, e.ours)}</Badge></TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground md:table-cell">{r.heroes.map((h) => (h.excl ? `${h.name} ${h.excl}` : h.name)).join(", ") || "–"}</TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}>{r.killsRank ? `#${r.killsRank}` : "–"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ShowMore>
      </Section>
    );
    return <Section title="Enemies to watch"><Empty>Kingdom #{opponent}&apos;s rosters haven&apos;t been collected yet. They&apos;re taken on the first KvK check of each day.</Empty></Section>;
  }

  const l = await getLikelyEnemies();
  if (!l) return null;
  return (
    <Section flush title="Enemies to watch"
      description={<>We have no opponent yet, so these are the strongest players of the {l.kingdoms.length} kingdoms within {l.within} numbers
        of ours, the likeliest to be drawn against us. Once we have an opponent, this ranks its players by troops, heroes and gear too.</>}>
      <div className="grid lg:grid-cols-[3fr_2fr]">
        <div>
          <Subhead className="px-(--card-spacing)">Players</Subhead>
          <ShowMore rows={l.players.length} noun="players" wide={15}>
            <Table className={EDGE}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={cn(TH, STICKY)}>Player</TableHead>
                  <TableHead className={TH}>Kingdom</TableHead>
                  <TableHead className={cn(TH, NUM)}>Power</TableHead>
                  <TableHead className={cn(TH, NUM, "hidden sm:table-cell")}>Kills</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {l.players.map((p) => (
                  <TableRow key={p.uid ?? `${p.kid}${p.name}`} className="group/row border-grid hover:bg-well">
                    <TableCell className={cn(STICKY, "max-w-40 sm:max-w-56")}><LikelyPlayer p={p} /></TableCell>
                    <TableCell className="font-mono text-xs"><Link className="hover:underline hover:underline-offset-2" href={`/kingdoms/${p.kid}`}>#{p.kid}</Link></TableCell>
                    <TableCell className={NUM}>{fmt(p.power)}</TableCell>
                    <TableCell className={cn(NUM, "hidden sm:table-cell")}>{fmt(p.kills)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ShowMore>
        </div>
        <div className="border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0">
          <Subhead className="px-(--card-spacing)">Kingdoms, toughest first</Subhead>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={TH}>Kingdom</TableHead>
                <TableHead className={cn(TH, NUM)}>Strongest</TableHead>
                <TableHead className={cn(TH, NUM)} title={`Players above ${fmt(l.best)}, [${HOME.tag}]'s strongest`}>Above our #1</TableHead>
                <TableHead className={cn(TH, NUM)} title={`Players above ${fmt(l.fifth)}, [${HOME.tag}]'s fifth strongest`}>Above our #5</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {l.kingdoms.map((k) => (
                <TableRow key={k.kid} className="border-grid">
                  <TableCell className="font-mono font-semibold"><Link className="hover:underline hover:underline-offset-2" href={`/kingdoms/${k.kid}`}>#{k.kid}</Link></TableCell>
                  <TableCell className={NUM}>{fmt(k.best)}</TableCell>
                  <TableCell className={NUM}>{k.aboveBest}</TableCell>
                  <TableCell className={NUM}>{k.aboveFifth}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="px-(--card-spacing) py-3 text-xs text-muted-foreground">How many of their players have more power than [{HOME.tag}]&apos;s strongest ({fmt(l.best)}) and fifth strongest ({fmt(l.fifth)}).</p>
        </div>
      </div>
    </Section>
  );
}
