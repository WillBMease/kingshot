import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import { findAlliance } from "@/lib/config";
import { getAllianceSummaries } from "@/lib/stats";
import { getParticipation } from "@/lib/participation";
import { when } from "@/lib/format";
import { AllianceSwitcher } from "@/components/AllianceSwitcher";
import { AllianceTabs } from "@/components/AllianceTabs";
import { Insights } from "@/components/Insights";
import { ParticipationTable } from "@/components/ParticipationTable";
import { Empty, Note, PageHeader, Placeholder, Section, Tag } from "@/components/kit";

const LINK = "underline underline-offset-2 hover:text-foreground";

export async function generateMetadata({ params }: PageProps<"/[tag]/participation">): Promise<Metadata> {
  const { tag } = await params;
  return { title: `[${decodeURIComponent(tag).toUpperCase()}] Participation` };
}

export default function ParticipationPage({ params }: PageProps<"/[tag]/participation">) {
  return (
    <Suspense fallback={<><Placeholder /><Placeholder className="h-96" /></>}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: { params: PageProps<"/[tag]/participation">["params"] }) {
  const { tag: raw } = await params;
  const alliance = findAlliance(decodeURIComponent(raw));
  if (!alliance) notFound();
  await connection();
  const [p, summaries] = await Promise.all([getParticipation(alliance.tag), getAllianceSummaries()]);
  const switcher = <AllianceSwitcher alliances={summaries} current={alliance.tag} base="participation" />;
  if (!p) return <>{switcher}<Empty card>No snapshots of [{alliance.tag}] yet.</Empty></>;

  return (
    <>
      {switcher}
      <PageHeader title={<><Tag>{p.tag}</Tag> {p.name}</>} sub={<>Participation · roster as of {when(p.takenAt)}</>} />
      <AllianceTabs tag={p.tag} current="participation" />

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
