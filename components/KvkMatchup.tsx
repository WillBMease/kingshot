// Sections of /kvk/matchup: the two kingdoms measure by measure, their depth, their alliances, and [IXO]
// against each of the opponent's strongest alliances.
import Link from "next/link";
import { HOME, KID } from "@/lib/config";
import { fmt } from "@/lib/format";
import { METRICS } from "@/lib/kingdomNorm";
import type { KingdomAge } from "@/lib/kingdomAge";
import { strongNote } from "@/lib/kvkInsights";
import { JOINERS, LEADERS, type AllianceSide, type Depth, type Matchup } from "@/lib/kvkMatchup";
import { cn } from "@/lib/utils";
import { Section, Subhead } from "./kit";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, STICKY, TH } from "./table-kit";
import { Badge } from "./ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const US = "var(--cat-1)", THEM = "var(--cat-2)";

export function SidesLegend({ opponent, className }: { opponent: number; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs", className)} aria-label="Legend">
      <li className="flex items-center gap-1.5 font-semibold"><i aria-hidden className="size-2.5 rounded-sm" style={{ background: US }} />#{KID} (us)</li>
      <li className="flex items-center gap-1.5"><i aria-hidden className="size-2.5 rounded-sm" style={{ background: THEM }} />#{opponent}</li>
    </ul>
  );
}

/** One bar split between the two sides, with a tick at the halfway point. */
function Split({ us, them }: { us: number; them: number }) {
  const share = us + them > 0 ? (us / (us + them)) * 100 : 50;
  return (
    <span aria-hidden className="relative flex h-2.5 flex-1 gap-0.5">
      <span className="rounded-l" style={{ width: `${share}%`, background: US }} />
      <span className="flex-1 rounded-r" style={{ background: THEM }} />
      <span className="absolute -inset-y-1 left-1/2 w-px bg-foreground/60" />
    </span>
  );
}

/** "+4.2%" for how far we are ahead (or behind) of them. */
const lead = (us: number, them: number) => { const r = us / them - 1; return `${r >= 0 ? "+" : "−"}${Math.abs(r * 100).toFixed(1)}%`; };
const tone = (us: number, them: number) => (Math.abs(us / them - 1) < 0.01 ? "text-muted-foreground" : us > them ? "text-good" : "text-bad");

export function MeasuresSection({ k, opponent }: { k: KingdomAge; opponent: number }) {
  const rows = METRICS.flatMap((m) => { const us = k.us?.by[m.key]?.value, them = k.me.by[m.key]?.value; return us && them ? [{ m, us, them }] : []; });
  if (!rows.length) return null;
  return (
    <Section flush title="Strength by strength" description={<>Each kingdom&apos;s top 100 on the game&apos;s own boards. The bold ones set the odds.</>}>
      <SidesLegend opponent={opponent} className="mb-2 px-(--card-spacing)" />
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={TH}>Measure</TableHead>
            <TableHead className={cn(TH, "text-right")}>Us</TableHead>
            <TableHead className={cn(TH, "hidden w-2/5 sm:table-cell")}><span className="sr-only">Split</span></TableHead>
            <TableHead className={cn(TH, "text-right sm:text-left")}>#{opponent}</TableHead>
            <TableHead className={cn(TH, "text-right")}>Our lead</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ m, us, them }) => (
            <TableRow key={m.key} className="border-grid">
              <TableCell title={m.note} className={cn("whitespace-normal", m.core && "font-semibold")}>{m.label}</TableCell>
              <TableCell className={NUM}>{fmt(us)}</TableCell>
              <TableCell className="hidden sm:table-cell"><span className="flex"><Split us={us} them={them} /></span></TableCell>
              <TableCell className={cn(NUM, "sm:text-left")}>{fmt(them)}</TableCell>
              <TableCell className={cn(NUM, tone(us, them))}>{lead(us, them)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Section>
  );
}

function DepthRows({ rows, label, value }: { rows: Depth[]; label: (d: Depth) => string; value: (n: number) => string }) {
  return (
    <ul className="space-y-2.5">
      {rows.map((d) => (
        <li key={d.n}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
            <span className="font-mono tabular-nums">{value(d.us)}</span>
            <span className="text-muted-foreground">{label(d)}</span>
            <span className="font-mono tabular-nums">{value(d.them)}</span>
          </div>
          <div className="flex"><Split us={d.us} them={d.them} /></div>
        </li>
      ))}
    </ul>
  );
}

export function DepthSection({ m, opponent }: { m: Matchup; opponent: number }) {
  return (
    <Section title="How deep each side goes"
      description={<>{m.players.us.toLocaleString("en-US")} of our players and {m.players.them.toLocaleString("en-US")} of theirs, from the top alliances on each side.</>}>
      <SidesLegend opponent={opponent} className="mb-4" />
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <Subhead>Who the strongest fighters are</Subhead>
          <DepthRows rows={m.best} label={(d) => `of the best ${d.n}`} value={String} />
        </div>
        <div>
          <Subhead>Combined power</Subhead>
          <DepthRows rows={m.power} label={(d) => `top ${d.n} each (us ${lead(d.us, d.them)})`} value={fmt} />
        </div>
      </div>
    </Section>
  );
}

export function DuelSection({ m }: { m: Matchup }) {
  if (!m.duels) return null;
  const { home, rows } = m.duels;
  return (
    <Section flush title={<>[{HOME.tag}] against their best</>}
      description={<>The castle goes to the alliance that holds it, so this compares rally line-ups: the {LEADERS} strongest members as leaders and the next {JOINERS} as
        joiners. &ldquo;Ahead&rdquo; lines both sides up by strength and counts the places where ours is stronger.</>}>
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={TH}>Against</TableHead>
            <TableHead className={cn(TH, "text-right")}>Leaders</TableHead>
            <TableHead className={cn(TH, "text-right")}>Joiners</TableHead>
            <TableHead className={cn(TH, "text-right")}>Ahead</TableHead>
            <TableHead className={cn(TH, "hidden sm:table-cell")}>Line-up</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow className="border-grid bg-brand-soft hover:bg-brand-soft">
            <TableCell className="font-mono text-xs font-semibold text-brand">[{HOME.tag}]</TableCell>
            <TableCell className={NUM}>{Math.round(home.leaders)}</TableCell>
            <TableCell className={NUM}>{Math.round(home.joiners)}</TableCell>
            <TableCell className={NUM}>–</TableCell>
            <TableCell className="hidden sm:table-cell" />
          </TableRow>
          {rows.map((r) => {
            const both = home.leaders > r.leaders && home.joiners > r.joiners, none = home.leaders <= r.leaders && home.joiners <= r.joiners;
            return (
              <TableRow key={r.aid} className="border-grid">
                <TableCell className="font-mono text-xs font-semibold"><Link href={`/kingdom/${r.aid}/readiness`} className="hover:underline hover:underline-offset-2">[{r.abbr}]</Link></TableCell>
                <TableCell className={NUM}>{Math.round(r.leaders)}</TableCell>
                <TableCell className={NUM}>{Math.round(r.joiners)}</TableCell>
                <TableCell className={NUM}>{r.ahead} of {r.of}</TableCell>
                <TableCell className="hidden sm:table-cell"><Badge variant={both ? "good" : none ? "bad" : "warn"}>{both ? "Ours is stronger" : none ? "Theirs is stronger" : home.leaders > r.leaders ? "Better leaders, weaker joiners" : "Weaker leaders, better joiners"}</Badge></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <p className="px-(--card-spacing) py-3 text-xs text-muted-foreground">This is strength on paper. Who turns up, timing and troop mix decide real fights.</p>
    </Section>
  );
}

const hrefOf = (a: AllianceSide) => (a.tag ? `/${a.tag}` : `/kingdom/${a.aid}/readiness`);

export function AlliancesSection({ m, opponent }: { m: Matchup; opponent: number }) {
  const max = Math.max(...m.alliances.map((a) => a.power));
  return (
    <Section flush title="Alliances on both sides" description={<>Strongest first. {strongNote} Open one for its members and their gear.</>}>
      <SidesLegend opponent={opponent} className="mb-2 px-(--card-spacing)" />
      <ShowMore rows={m.alliances.length} noun="alliances" wide={15}>
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(TH, STICKY)}>Alliance</TableHead>
              <TableHead className={cn(TH, "text-right")}>Power</TableHead>
              <TableHead className={cn(TH, "hidden w-1/4 md:table-cell")}><span className="sr-only">Power bar</span></TableHead>
              <TableHead className={cn(TH, "text-right")} title="Growth over about a week">7d</TableHead>
              <TableHead className={cn(TH, "text-right")} title={strongNote}>Fighters</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title={`Average score of the ${LEADERS} strongest`}>Leaders</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")} title={`Average score of the next ${JOINERS}`}>Joiners</TableHead>
              <TableHead className={cn(TH, "hidden text-right lg:table-cell")} title="Members with tier 10 troops">T10</TableHead>
              <TableHead className={cn(TH, "hidden text-right lg:table-cell")} title="Average exclusive gear level of the heroes in their defense line-up">Excl. gear</TableHead>
              <TableHead className={cn(TH, "hidden text-right lg:table-cell")}>Members</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {m.alliances.map((a) => {
              const g = a.gain7 != null && a.power > a.gain7 ? (a.gain7 / (a.power - a.gain7)) * 100 : null;
              return (
                <TableRow key={a.aid} className="group/row border-grid hover:bg-well">
                  <TableCell className={cn(STICKY, "max-w-32 sm:max-w-52")}>
                    <Link href={hrefOf(a)} className="flex min-w-0 items-center gap-2 hover:underline hover:underline-offset-2">
                      <i role="img" aria-label={a.ours ? "ours" : `#${opponent}`} className="size-2.5 flex-none rounded-sm" style={{ background: a.ours ? US : THEM }} />
                      <span className={cn("truncate", a.home && "text-brand")}><span className="font-mono text-xs font-semibold">[{a.abbr}]</span> {a.name}</span>
                    </Link>
                  </TableCell>
                  <TableCell className={NUM}>{fmt(a.power)}</TableCell>
                  <TableCell className="hidden md:table-cell"><span aria-hidden className="block h-2 rounded" style={{ width: `${(a.power / max) * 100}%`, background: a.ours ? US : THEM }} /></TableCell>
                  <TableCell className={NUM}>{g != null ? `${g >= 0 ? "+" : "−"}${Math.abs(g).toFixed(1)}%` : "–"}</TableCell>
                  <TableCell className={NUM}>{a.strong}</TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}>{Math.round(a.leaders)}</TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}>{Math.round(a.joiners)}</TableCell>
                  <TableCell className={cn(NUM, "hidden lg:table-cell")}>{a.t10}</TableCell>
                  <TableCell className={cn(NUM, "hidden lg:table-cell")}>{a.exclusive.toFixed(1)}</TableCell>
                  <TableCell className={cn(NUM, "hidden lg:table-cell")}>{a.members}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ShowMore>
    </Section>
  );
}
