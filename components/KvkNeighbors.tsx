// KvK page sections: the kingdoms around ours (likely opponents) and the opponent's alliances we hold
// full rosters for.
import Link from "next/link";
import { KID, NEIGHBOR_RANGE, OPPONENT_TOP } from "@/lib/config";
import { getNeighbors, getOpponentAlliances, getPairingStats } from "@/lib/neighbors";
import { KvkStatus, pairingNote } from "@/components/KingdomCompare";
import { fmt, when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Empty, Section } from "@/components/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EDGE, NUM, TH } from "@/components/table-kit";

/** Days old a kingdom is when it first joins KvK matchmaking (observed: season 24 took kingdoms opened by Sep 20). */
const KVK_AGE = 70;

export async function NeighborsSection({ opponent }: { opponent?: number | null }) {
  const [rows, stats] = await Promise.all([getNeighbors(), getPairingStats()]);
  const us = rows.find((r) => r.ours);
  return (
    <Section
      flush
      title="Neighbouring kingdoms"
      description={<>
        {opponent != null
          ? <>KvK pairs kingdoms of about the same age. This season ours is #{opponent}.</>
          : <>KvK pairs kingdoms of about the same age, and kingdoms open in number order, so our opponent will very likely be
            one of these. A kingdom joins KvK at about {KVK_AGE} days old.{pairingNote(stats)}</>}
        {us?.ageDays != null && <> We&apos;re {us.ageDays} days old.</>} Kingdoms #{KID - NEIGHBOR_RANGE}–#{KID + NEIGHBOR_RANGE},
        updated daily.
      </>}
    >
      {!rows.length ? <div className="px-4"><Empty>No neighbour data yet. It&apos;s collected with the daily snapshot.</Empty></div> : (
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(TH, "sticky left-0 z-10 bg-card")}>Kingdom</TableHead>
              <TableHead className={cn(TH, "text-right")}>Age</TableHead>
              <TableHead className={cn(TH, "text-right")}>Power</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>7d gain</TableHead>
              <TableHead className={cn(TH, "text-right")} title="Combined power of the kingdom's top 10 players">Top 10</TableHead>
              <TableHead className={cn(TH, "hidden text-right md:table-cell")} title="Players active in the last 7 days">Active</TableHead>
              <TableHead className={cn(TH, "hidden lg:table-cell")}>Strongest player</TableHead>
              <TableHead className={cn(TH, "hidden md:table-cell")}>#1 alliance</TableHead>
              <TableHead className={TH}>KvK now</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.kid} className={cn("border-grid", r.ours && "bg-brand-soft hover:bg-brand-soft")}>
                <TableCell className={cn("sticky left-0 z-10 font-mono font-semibold", r.ours ? "bg-brand-soft" : "bg-card")}>
                  <Link href={r.ours ? "/kingdom" : `/kingdoms/${r.kid}`} className="hover:underline hover:underline-offset-2">#{r.kid}</Link>
                  {r.ours && <span className="ml-1.5 font-sans text-xs font-medium text-brand">us</span>}
                </TableCell>
                <TableCell className={NUM} title={r.openedOn ? `Opened ${r.openedOn}` : undefined}>
                  <span className={cn(r.ageDays != null && r.ageDays >= KVK_AGE ? "text-foreground" : "text-muted-foreground")}>
                    {r.ageDays != null ? `${r.ageDays}d` : "–"}
                  </span>
                </TableCell>
                <TableCell className={NUM}>{fmt(r.power)}</TableCell>
                <TableCell className={cn(NUM, "hidden sm:table-cell")}>{r.gain7 != null ? `+${fmt(r.gain7)}` : "–"}</TableCell>
                <TableCell className={NUM}>{fmt(r.top10)}</TableCell>
                <TableCell className={cn(NUM, "hidden md:table-cell")}>{fmt(r.active7)}</TableCell>
                <TableCell className="hidden max-w-[12rem] lg:table-cell">
                  {r.topPlayer ? <span className="block truncate">{r.topPlayer.name} <span className="font-mono text-xs text-muted-foreground">{fmt(r.topPlayer.power)}</span></span> : "–"}
                </TableCell>
                <TableCell className="hidden max-w-[12rem] md:table-cell">
                  {r.topAlliance ? <span className="block truncate"><span className="font-mono text-xs font-semibold">[{r.topAlliance.abbr}]</span> <span className="font-mono text-xs text-muted-foreground">{fmt(r.topAlliance.power)}</span></span> : "–"}
                </TableCell>
                <TableCell>
                  <KvkStatus n={r} stats={stats} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  );
}

export async function OpponentSection({ kid }: { kid: number }) {
  const rows = await getOpponentAlliances(kid);
  return (
    <Section
      flush
      title={<>Kingdom #{kid}&apos;s top alliances</>}
      description={<>
        Full daily rosters of the opponent&apos;s top {OPPONENT_TOP} alliances, with heroes, governor gear and charms
        (estimated where hidden). Open an alliance for its members and Readiness tab.
      </>}
    >
      {!rows.length ? <div className="px-4"><Empty>No opponent rosters yet. They&apos;re taken on the first KvK check of each day.</Empty></div> : (
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(TH, "w-10 text-right")}>#</TableHead>
              <TableHead className={TH}>Alliance</TableHead>
              <TableHead className={cn(TH, "text-right")}>Power</TableHead>
              <TableHead className={cn(TH, "text-right")}>Profiles</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Captured</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={r.aid} className="border-grid">
                <TableCell className={NUM}>{r.rank ?? i + 1}</TableCell>
                <TableCell className="max-w-[14rem] sm:max-w-none">
                  <Link href={`/kingdom/${r.aid}/readiness`} className="block truncate hover:underline hover:underline-offset-2">
                    <span className="font-mono text-xs font-semibold">[{r.abbr ?? "?"}]</span> {r.name}
                  </Link>
                </TableCell>
                <TableCell className={NUM}>{fmt(r.power)}</TableCell>
                <TableCell className={NUM}>{r.profiled}/{r.members ?? "?"}</TableCell>
                <TableCell className={cn(NUM, "hidden sm:table-cell")}>{when(r.takenAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  );
}
