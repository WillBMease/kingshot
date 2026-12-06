import type { MemberProfile } from "@/lib/readiness";
import { avatarSrc, fmt } from "@/lib/format";
import { gearSummary, troopLabel, type TroopType } from "@/lib/profile";
import { dayKey } from "@/lib/days";
import { cn } from "@/lib/utils";
import { Columns, Section, Subhead } from "./kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { HeroCard } from "./HeroCard";
import { Avatar } from "./Avatar";
import { EDGE, NUM, TH } from "./table-kit";


const troop = (t: TroopType | null) =>
  !t ? "–" : t.truegold ? `Truegold ${t.tgLevel ?? ""}`.trim() : `Tier ${t.tier ?? "?"}`;

export function MemberProfileSections({ p }: { p: MemberProfile }) {
  const g = gearSummary(p.heroes);
  const facts: [string, React.ReactNode][] = [
    ["Best troops", troopLabel(p.troops)],
    ["Infantry", troop(p.troops?.infantry ?? null)],
    ["Cavalry", troop(p.troops?.cavalry ?? null)],
    ["Archers", troop(p.troops?.archer ?? null)],
    ["VIP", p.vip ?? "–"],
    ["City", p.coords ? `X ${p.coords[0]}, Y ${p.coords[1]}` : "–"],
  ];
  return (
    <>
      <Section
        title="Arena defense heroes"
        description={<>
          {g.red} of {g.pieces} gear pieces are Red · average enhancement +{g.avgEnh?.toFixed(0) ?? "–"} ·
          average mastery {g.avgRefine?.toFixed(1) ?? "–"} · average exclusive Lv {g.avgExcl?.toFixed(1) ?? "–"}
        </>}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {p.heroes.map((h) => <HeroCard key={h.id} h={h} />)}
        </div>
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
                      ? <span className={b.rank < b.was ? "text-good" : "text-bad"}>{b.rank < b.was ? "▲" : "▼"} {Math.abs(b.was - b.rank)}</span>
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

      <Section title="Hero upgrades since tracking started" flush={p.changes.length > 0}>
        {p.changes.length ? (
          <Table className={EDGE}>
            <TableHeader>
              <TableRow>
                <TableHead className={TH}>Hero</TableHead>
                <TableHead className={TH}>What</TableHead>
                <TableHead className={cn(TH, "text-right")}>From</TableHead>
                <TableHead className={cn(TH, "text-right")}>To</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.changes.map((c, i) => (
                <TableRow key={i}>
                  <TableCell>{c.hero}</TableCell>
                  <TableCell className="whitespace-normal">{c.what}</TableCell>
                  <TableCell className={NUM}>{c.from}</TableCell>
                  <TableCell className={NUM}>{c.to}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-muted-foreground">
            No hero, skill or gear changes since profiles were first tracked ({dayKey(p.firstAt)}).
            Upgrades show up here as they happen.
          </p>
        )}
      </Section>
    </>
  );
}
