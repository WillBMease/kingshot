import { fmt, idleText } from "@/lib/format";
import { getActivityHistory } from "@/lib/history";
import { cn } from "@/lib/utils";
import { Empty, Section } from "@/components/kit";
import { ActiveHours } from "@/components/ActiveHours";
import { DailyActiveChart, WeekHeatmap } from "@/components/ActivityCharts";
import { MemberLink } from "@/components/Avatar";
import { ShowMore } from "@/components/ShowMore";
import { EDGE, NUM, TH } from "@/components/table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TabProps } from "./AllianceTabPage";

/** When members are on, how that has changed day to day, and who has gone quiet. */
export async function ActivityTab({ alliance, d }: TabProps) {
  const h = await getActivityHistory(alliance);
  const quiet = d.members
    .filter((m) => (m.idleHours ?? 0) >= 24 || (m.flatDays ?? 0) >= 2)
    .sort((a, b) => (b.flatDays ?? 0) - (a.flatDays ?? 0) || (b.idleHours ?? 0) - (a.idleHours ?? 0));

  return (
    <>
      <Section title="Active hours" description="When members are on, by hour of the day, over the last week.">
        <ActiveHours pulse={d.pulse} />
      </Section>

      <Section title="By weekday and hour" description="The same measure split by day of the week, so weekend habits show up.">
        <WeekHeatmap pulse={h.pulse} />
      </Section>

      <Section title="Members active each day" description="Share of members whose power changed since the day before, over all tracked days.">
        <DailyActiveChart daily={h.daily} />
      </Section>

      <Section title="Gone quiet" flush description="No power change in the last 24 hours, or flat for 2+ days. Longest flat first.">
        {quiet.length ? (
          <ShowMore rows={quiet.length} noun="members" wide={15}>
            <Table className={EDGE}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={TH}>Member</TableHead>
                  <TableHead className={cn(TH, NUM)}>Last change</TableHead>
                  <TableHead className={cn(TH, NUM)}>Flat</TableHead>
                  <TableHead className={cn(TH, NUM)}>Power</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {quiet.map((m) => (
                  <TableRow key={m.uid}>
                    <TableCell><MemberLink uid={m.uid} name={m.name} avatar={m.avatar} size={24} sub={m.rank != null ? `R${m.rank}` : undefined} /></TableCell>
                    <TableCell className={NUM}>{m.idleHours == null ? "–" : `${m.idleAtLeast ? ">" : ""}${idleText(m.idleHours)} ago`}</TableCell>
                    <TableCell className={NUM}>{m.flatDays ? `${m.flatDays}d` : "–"}</TableCell>
                    <TableCell className={NUM}>{fmt(m.power)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ShowMore>
        ) : <Empty>Everyone&apos;s power has changed in the last day.</Empty>}
      </Section>
    </>
  );
}
