import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getEvent } from "@/lib/events";
import { fmt, when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AllianceShareTable } from "@/components/AllianceShareTable";
import { Columns, Note, PageHeader, Placeholder, Section } from "@/components/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TH } from "@/components/table-kit";
import { ShowMore } from "@/components/ShowMore";


export default function EventPage({ params }: PageProps<"/events/[slug]/[dateKey]">) {
  return (
    <Suspense fallback={<Placeholder className="h-[400px]" />}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: { params: PageProps<"/events/[slug]/[dateKey]">["params"] }) {
  const { slug, dateKey } = await params;
  await connection();
  const e = await getEvent(`${decodeURIComponent(slug)}:${decodeURIComponent(dateKey)}`);
  if (!e) notFound();
  return (
    <>
      <PageHeader
        back={{ href: "/events", label: "All events" }}
        title={e.title}
        sub={<>
          {e.status === "running" ? "Running" : "Ended"} · captured {e.capturedAt ? when(e.capturedAt) : "–"}
          {e.minutesBeforeEnd != null && !e.isFinal && <> ({e.minutesBeforeEnd} min before the end; later points aren&apos;t included)</>}
        </>}
      />
      {e.note && <Note>{e.note}</Note>}
      <Note>
        Top {e.rowCount}{e.cutoff ? <> · last place scored {fmt(e.cutoff)}</> : null}.{" "}
        {e.allianceBasis === "event"
          ? "Alliances come from our own roster snapshots taken around the event."
          : "We have no roster snapshots from back then, so alliances are the ones players are in today."}
      </Note>
      <Columns>
        <Section title="Board" flush className="self-start">
          <ShowMore rows={e.rows.length} noun="players">
            <Table className="[&_tr>*:first-child]:pl-4 [&_tr>*:last-child]:pr-4">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={cn(TH, "w-10 text-right")}>#</TableHead>
                  <TableHead className={cn(TH, "sticky left-0 z-10 bg-card")}>Player</TableHead>
                  <TableHead className={TH}>Alliance</TableHead>
                  <TableHead className={cn(TH, "text-right")}>Score</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {e.rows.map((r) => (
                  <TableRow key={r.rank} className={cn("border-grid", r.tracked && "bg-brand-soft hover:bg-brand-soft")}>
                    <TableCell className="text-right font-mono">{r.rank}</TableCell>
                    <TableCell className={cn("sticky left-0 z-10 max-w-[11rem] truncate font-medium sm:max-w-[18rem]", r.tracked ? "bg-brand-soft" : "bg-card")}>
                      {r.tracked && r.uid
                        ? <Link href={`/member/${r.uid}`} className="underline-offset-2 hover:underline">{r.name}</Link>
                        : r.name}
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold">
                      {r.abbr && r.abbr !== "?" ? `[${r.abbr}]` : <span className="text-muted-foreground">–</span>}
                    </TableCell>
                    <TableCell className="text-right font-mono">{fmt(r.score)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ShowMore>
        </Section>
        <Section title="By alliance" flush className="self-start">
          <AllianceShareTable rows={e.alliances} />
        </Section>
      </Columns>
    </>
  );
}
