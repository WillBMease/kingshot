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

export async function generateMetadata({ params }: PageProps<"/[tag]/participation">): Promise<Metadata> {
  const { tag } = await params;
  return { title: `[${decodeURIComponent(tag).toUpperCase()}] Participation` };
}

export default function ParticipationPage({ params }: PageProps<"/[tag]/participation">) {
  return (
    <Suspense fallback={<><div className="skeleton" /><div className="skeleton" style={{ height: 400 }} /></>}>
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
  if (!p) return <>{switcher}<div className="panel empty">No snapshots of [{alliance.tag}] yet.</div></>;

  return (
    <>
      {switcher}
      <header className="page">
        <h1><span className="tag">[{p.tag}]</span> {p.name}</h1>
        <span className="sub">Participation · roster as of {when(p.takenAt)}</span>
      </header>
      <AllianceTabs tag={p.tag} current="participation" />

      <p className="note">
        Event and KvK boards only publish the <strong>top 100</strong>, so a blank means &quot;scored below the board&apos;s
        last place&quot;, not &quot;did nothing&quot;.
        {p.historyDays < 7 && <> Until there&apos;s a week of history, 7d growth compares against the earliest snapshot.</>}
        {!p.kvk && <> KvK prep columns appear once a <Link href="/kvk">Mighty key</Link> is collecting them.</>}
      </p>

      {p.insights.length > 0 && (
        <section className="panel">
          <h2>Highlights</h2>
          <Insights items={p.insights} />
        </section>
      )}

      <section className="panel">
        <h2>Members</h2>
        <p className="sub panel-note">
          {p.eventCount
            ? <>Showing the {p.events.length} most recent of {p.eventCount} stored event{p.eventCount === 1 ? "" : "s"}. See <Link href="/events">Events</Link> for full boards.</>
            : "No event boards stored yet."}
          {p.kvk && <> KvK season {p.kvk.season} vs #{p.kvk.opponent ?? "?"}: {p.finishedDays} finished prep day{p.finishedDays === 1 ? "" : "s"}.</>}
          {" "}Click a column to sort.
        </p>
        <ParticipationTable
          rows={p.rows}
          events={p.events.map((e) => ({ short: e.short, cutoff: e.cutoff, rowCount: e.rowCount }))}
          kvkPhases={p.kvkPhases.map((k) => ({ label: k.label, final: k.final, cutoff: k.cutoff }))}
          eventCount={p.eventCount}
          fileStem={`${p.tag}-participation-${p.takenAt.slice(0, 10)}`}
        />
      </section>
    </>
  );
}
