// Who joined, left or switched alliances among IXO, FLO and the kingdom's other top alliances.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getMoves } from "@/lib/moves";
import { CENSUS_TOP } from "@/lib/config";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader, Placeholder, Section } from "@/components/kit";
import { Delta } from "@/components/Delta";
import { MovesFeed } from "@/components/MovesFeed";
import { NUM, TH } from "@/components/table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "Moves" };

export default function MovesPage() {
  return (
    <>
      <PageHeader title="Moves" sub={<>Who joined, left or switched alliances among [IXO], [FLO] and the top {CENSUS_TOP} alliances, from the hourly and daily rosters.</>} />
      <Suspense fallback={<><Placeholder /><Placeholder className="h-96" /></>}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  await connection();
  const m = await getMoves(14);
  return (
    <>
      <Section title="Net flow" flush description={`Members gained and lost over the last ${m.days} days. Power is what they had when they moved.`}>
        {m.flow.length ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, "pl-(--card-spacing)")}>Alliance</TableHead>
                <TableHead className={cn(TH, NUM)}>In</TableHead>
                <TableHead className={cn(TH, NUM)}>Out</TableHead>
                <TableHead className={cn(TH, NUM, "pr-(--card-spacing)")}>Net power</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.flow.map((f) => (
                <TableRow key={f.aid} className={cn("hover:bg-well", f.tracked && "bg-brand-soft/40")}>
                  <TableCell className="pl-(--card-spacing)">
                    <Link href={f.tracked ? `/${f.label}` : `/kingdom/${f.aid}`}
                      className={cn("font-mono text-xs font-semibold hover:underline hover:underline-offset-2", f.tracked && "text-brand")}>[{f.label}]</Link>
                  </TableCell>
                  <TableCell className={NUM}>{f.joined ? `+${f.joined}` : "–"}</TableCell>
                  <TableCell className={NUM}>{f.left ? `−${f.left}` : "–"}</TableCell>
                  <TableCell className={cn(NUM, "pr-(--card-spacing)")}>{f.netPower ? <Delta value={f.netPower} /> : fmt(0)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : <p className="px-(--card-spacing) pb-4 text-muted-foreground">No moves recorded yet.</p>}
      </Section>
      <Section title="Feed" description="Newest first. The time is the hourly roster that first showed the change.">
        <MovesFeed moves={m.moves} />
      </Section>
    </>
  );
}
