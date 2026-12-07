import Link from "next/link";
import { getParticipation } from "@/lib/participation";
import { Empty, Note, Section } from "@/components/kit";
import { Insights } from "@/components/Insights";
import { ParticipationTable } from "@/components/ParticipationTable";
import type { TabProps } from "./AllianceTabPage";

const LINK = "underline underline-offset-2 hover:text-foreground";

/** Who shows up on event and KvK boards (our alliances only). */
export async function ParticipationTab({ alliance }: TabProps) {
  if (alliance.kind !== "tracked") return null;
  const p = await getParticipation(alliance.tag);
  if (!p) return <Empty card>No snapshots of [{alliance.tag}] yet.</Empty>;

  return (
    <>
      <Note>
        Event and KvK boards only publish the <strong>top 100</strong>, so a blank means &quot;scored below the board&apos;s
        last place&quot;, not &quot;did nothing&quot;.
        {p.historyDays < 7 && <> Until there&apos;s a week of history, 7d growth compares against the earliest snapshot.</>}
        {!p.kvk && <> KvK prep columns appear once the kingdom has a <Link href="/kvk" className={LINK}>KvK matchup</Link>.</>}
      </Note>

      {p.insights.length > 0 && (
        <Section title="Highlights">
          <Insights items={p.insights} />
        </Section>
      )}

      <Section
        title="Members"
        flush
        description={<>
          {p.eventCount
            ? <>Showing the {p.events.length} most recent of {p.eventCount} stored event{p.eventCount === 1 ? "" : "s"}. See <Link href="/events" className={LINK}>Events</Link> for full boards.</>
            : "No event boards stored yet."}
          {p.kvk && <> KvK season {p.kvk.season} vs #{p.kvk.opponent ?? "?"}: {p.finishedDays} finished prep day{p.finishedDays === 1 ? "" : "s"}.</>}
          {" "}Tap a column to sort; more columns on wider screens.
        </>}
      >
        <ParticipationTable
          rows={p.rows}
          events={p.events.map((e) => ({ short: e.short, cutoff: e.cutoff, rowCount: e.rowCount }))}
          kvkPhases={p.kvkPhases.map((k) => ({ label: k.label, final: k.final, cutoff: k.cutoff }))}
          eventCount={p.eventCount}
          fileStem={`${p.tag}-participation-${p.takenAt.slice(0, 10)}`}
        />
      </Section>
    </>
  );
}
