// Members who left an alliance in the last 30 days, and where they are now.
import Link from "next/link";
import type { Departed } from "@/lib/stats";
import { NO_ALLIANCE } from "@/lib/config";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MemberLink } from "./Avatar";
import { Empty } from "./kit";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, TH } from "./table-kit";
import { Badge } from "./ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

function Now({ m }: { m: Departed }) {
  if (m.nowIn) return <Badge variant="info" asChild><Link href={`/${m.nowIn}`}>→ {m.nowIn}</Link></Badge>;
  if (!m.nowOutside) return <span className="text-muted-foreground">–</span>;
  const label = m.nowOutside === NO_ALLIANCE ? "No alliance" : `→ ${m.nowOutside}`;
  return (
    <span className="flex flex-col items-start gap-0.5">
      {m.nowAid && m.nowOutside !== NO_ALLIANCE
        ? <Badge variant="muted" asChild><Link href={`/kingdom/${m.nowAid}`}>{label}</Link></Badge>
        : <Badge variant="muted">{label}</Badge>}
      {m.powerNow != null && <span className="font-mono text-xs text-muted-foreground">{fmt(m.powerNow)} now</span>}
    </span>
  );
}

export function DepartedTable({ left }: { left: Departed[] }) {
  if (!left.length) return <Empty>Nobody has left since tracking started.</Empty>;
  return (
    <ShowMore rows={left.length} noun="members" phone={5} wide={10}>
      <Table className={EDGE}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={TH}>Member</TableHead>
            <TableHead className={cn(TH, NUM)}>Power</TableHead>
            <TableHead className={cn(TH, NUM, "hidden sm:table-cell")}>Last seen</TableHead>
            <TableHead className={TH}>Now</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {left.map((m) => (
            <TableRow key={m.uid} className="hover:bg-well">
              <TableCell>
                <div className="max-w-40 sm:max-w-56">
                  <MemberLink uid={m.uid} name={m.name} avatar={m.avatar} gid={m.gid} size={28} />
                </div>
              </TableCell>
              <TableCell className={NUM}>{fmt(m.power)}</TableCell>
              <TableCell className={cn(NUM, "hidden sm:table-cell")}>{m.lastSeen}</TableCell>
              <TableCell><Now m={m} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ShowMore>
  );
}
