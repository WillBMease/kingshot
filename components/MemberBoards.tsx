// A player's places on the kingdom's top-100 boards, with a week of movement and their best place.
import Link from "next/link";
import { boardOf, scoreLabel } from "@/lib/boards";
import { shortDay } from "@/lib/days";
import type { MemberBoard } from "@/lib/leaderboards";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Delta } from "./Delta";
import { Section } from "./kit";
import { EDGE, NUM, TH } from "./table-kit";
import { ShowMore } from "./ShowMore";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

export function MemberBoards({ boards }: { boards: MemberBoard[] }) {
  if (!boards.length) return null;
  const on = boards.filter((b) => b.rank != null).length;
  return (
    <Section flush title="Top-100 places" description={<>On {on} of the kingdom&apos;s leaderboards now. Changes are over about a week.</>}>
      <ShowMore rows={boards.length} noun="boards" wide={10}>
        <Table className={EDGE}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={TH}>Board</TableHead>
              <TableHead className={cn(TH, "text-right")}>Place</TableHead>
              <TableHead className={cn(TH, "text-right")}>Moved</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Score</TableHead>
              <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>7d gain</TableHead>
              <TableHead className={cn(TH, "text-right")}>Best</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {boards.map((b) => {
              const stage = ["Ancient Trial", "Progress"].includes(boardOf(b.board)!.group);
              return (
                <TableRow key={b.board} className="border-grid">
                  <TableCell><Link href={`/kingdom/leaderboards?board=${b.board}`} className="hover:underline hover:underline-offset-2">{boardOf(b.board)!.label}</Link></TableCell>
                  <TableCell className={NUM}>{b.rank != null ? `#${b.rank}` : <span className="text-muted-foreground">off</span>}</TableCell>
                  <TableCell className={NUM}><Delta value={b.rank != null && b.was != null ? b.was - b.rank : null} format={String} /></TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}>{scoreLabel(b.board, b.score) ?? fmt(b.score)}</TableCell>
                  <TableCell className={cn(NUM, "hidden sm:table-cell")}><Delta value={b.gain7} format={stage ? String : fmt} /></TableCell>
                  <TableCell className={NUM} title={`On ${shortDay(b.bestDay)}`}>#{b.best}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ShowMore>
    </Section>
  );
}
