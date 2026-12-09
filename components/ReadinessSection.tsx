import type { Readiness } from "@/lib/readiness";
import { when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Section } from "./kit";
import { Avatar } from "./Avatar";
import { CARD_GRID, EDGE, NUM, ShareBar, TH } from "./table-kit";
import { ReadinessTable } from "./ReadinessTable";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const zero = <span className="text-muted-foreground">0</span>;

/** Alliance-wide heroes, gear, troops and leaderboard presence from the latest full profiles. */
export function ReadinessSection({ r }: { r: Readiness }) {
  const maxUse = Math.max(...r.heroUsage.map((h) => h.count), 1);
  const maxTier = Math.max(...r.troopTiers.map((t) => t.count), 1);
  return (
    <>
      <Section title="Combat readiness" flush description={<>
        From full profiles captured {when(r.takenAt)}: {r.coverage.profiled} of {r.coverage.members} members,
        {" "}{r.coverage.gearVisible} showing governor gear. For the rest, dotted values are their gear as last
        seen visible, and values marked ~ are estimates from Molten Fort and Crystal Cave progress (rougher for the strongest players). Tap a column to sort.
      </>}>
        <ReadinessTable rows={r.rows} />
      </Section>

      <div className={CARD_GRID}>
        <Section title="Defense heroes fielded" flush>
          <div className="@container">
            <Table className={EDGE}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={TH}>Hero</TableHead>
                  <TableHead className={TH}>Members using</TableHead>
                  <TableHead className={cn(TH, NUM)}>Avg excl</TableHead>
                  <TableHead className={cn(TH, NUM, "hidden @sm:table-cell")}>Avg gear +</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.heroUsage.map((h) => (
                  <TableRow key={h.name} className="hover:bg-well">
                    <TableCell>
                      <span className="flex items-center gap-2.5"><Avatar src={h.icon} name={h.name} size={24} />{h.name}</span>
                    </TableCell>
                    <TableCell><ShareBar fraction={h.count / maxUse}>{h.count}</ShareBar></TableCell>
                    <TableCell className={NUM}>{h.avgExcl.toFixed(1)}</TableCell>
                    <TableCell className={cn(NUM, "hidden @sm:table-cell")}>+{h.avgEnh.toFixed(0)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>

        <Section title="Troop tiers" flush>
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={TH}>Best tier</TableHead>
                <TableHead className={cn(TH, "w-full")}>Members</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.troopTiers.map((t) => (
                <TableRow key={t.label} className="hover:bg-well">
                  <TableCell><span className="font-mono text-xs font-semibold">{t.label === "–" ? "Unknown" : t.label}</span></TableCell>
                  <TableCell><ShareBar fraction={t.count / maxTier}>{t.count}</ShareBar></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Section title="Kingdom leaderboard presence" flush>
          <div className="@container">
            <Table className={EDGE}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={TH}>Board</TableHead>
                  <TableHead className={cn(TH, NUM)}>Top 10</TableHead>
                  <TableHead className={cn(TH, NUM, "hidden @sm:table-cell")}>Top 50</TableHead>
                  <TableHead className={cn(TH, NUM)}>Top 100</TableHead>
                  <TableHead className={TH}>Best</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.topSpots.map((s) => (
                  <TableRow key={s.board} className="hover:bg-well">
                    <TableCell>{s.board}</TableCell>
                    <TableCell className={NUM}>{s.top10 || zero}</TableCell>
                    <TableCell className={cn(NUM, "hidden @sm:table-cell")}>{s.top50 || zero}</TableCell>
                    <TableCell className={NUM}>{s.top100 || zero}</TableCell>
                    <TableCell>
                      <div className="max-w-36 truncate @md:max-w-48" title={s.best ? `#${s.best.rank} ${s.best.name}` : undefined}>
                        {s.best ? <><span className={NUM}>#{s.best.rank}</span> {s.best.name}</> : "–"}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>
      </div>
    </>
  );
}
