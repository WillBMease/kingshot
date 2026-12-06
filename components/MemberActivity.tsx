import Link from "next/link";
import type { getMemberActivity } from "@/lib/events";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Columns, Section } from "./kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { EDGE, NUM, TH } from "./table-kit";

type Activity = Awaited<ReturnType<typeof getMemberActivity>>;


/** A member's event placements and KvK prep points. */
export function MemberActivity({ a, eventCount }: { a: Activity; eventCount: number }) {
  return (
    <Columns>
      <Section title="Event placements" description={`On ${a.events.length} of ${eventCount} stored event boards (top 100 only).`} flush={a.events.length > 0}>
        {a.events.length ? (
          <Table className={EDGE}>
            <TableHeader>
              <TableRow>
                <TableHead className={TH}>Event</TableHead>
                <TableHead className={cn(TH, "text-right")}>Kingdom rank</TableHead>
                <TableHead className={cn(TH, "text-right")}>Score</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {a.events.map((e) => {
                const [slug, dateKey] = e.eventId.split(":");
                return (
                  <TableRow key={e.eventId}>
                    <TableCell><Link href={`/events/${slug}/${dateKey}`} className="hover:underline hover:underline-offset-2">{e.short}</Link></TableCell>
                    <TableCell className={NUM}>#{e.rank}</TableCell>
                    <TableCell className={NUM}>{fmt(e.score)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : <p className="text-muted-foreground">Not in the top 100 of any stored event.</p>}
      </Section>
      <Section title="KvK prep points" flush={a.kvk.length > 0}>
        {a.kvk.length ? (
          <Table className={EDGE}>
            <TableHeader>
              <TableRow>
                <TableHead className={TH}>Season</TableHead>
                <TableHead className={TH}>Phase</TableHead>
                <TableHead className={cn(TH, "text-right")}>Rank</TableHead>
                <TableHead className={cn(TH, "text-right")}>Points</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {a.kvk.map((k) => (
                <TableRow key={`${k.season}-${k.phase}`}>
                  <TableCell className="font-mono tabular-nums">{k.season}</TableCell>
                  <TableCell>{k.label}{!k.final && k.phase !== "overall" && <span className="text-muted-foreground"> (live)</span>}</TableCell>
                  <TableCell className={NUM}>{k.rank != null ? `#${k.rank}` : "–"}</TableCell>
                  <TableCell className={NUM}>{fmt(k.score)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-muted-foreground">
            No KvK prep points recorded. They appear once the kingdom has a{" "}
            <Link href="/kvk" className="text-foreground underline underline-offset-2">KvK matchup</Link>.
          </p>
        )}
      </Section>
    </Columns>
  );
}
