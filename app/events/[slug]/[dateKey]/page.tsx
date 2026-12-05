import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getEvent } from "@/lib/events";
import { fmt, when } from "@/lib/format";
import { AllianceShareTable } from "@/components/AllianceShareTable";

export default function EventPage({ params }: PageProps<"/events/[slug]/[dateKey]">) {
  return (
    <Suspense fallback={<div className="skeleton" style={{ height: 400 }} />}>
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
      <Link href="/events" className="back">← All events</Link>
      <header className="page">
        <h1>{e.title}</h1>
        <span className="sub">
          {e.status === "running" ? "Running" : "Ended"} · captured {e.capturedAt ? when(e.capturedAt) : "–"}
          {e.minutesBeforeEnd != null && !e.isFinal && <> ({e.minutesBeforeEnd} min before the end; later points aren&apos;t included)</>}
        </span>
      </header>
      {e.note && <p className="note">{e.note}</p>}
      <p className="note">
        Top {e.rowCount}{e.cutoff ? <> · last place scored {fmt(e.cutoff)}</> : null}.{" "}
        {e.allianceBasis === "event"
          ? "Alliances come from our own roster snapshots taken around the event."
          : "We have no roster snapshots from back then, so alliances are the ones players are in today."}
      </p>
      <div className="cols">
        <section className="panel">
          <h2>Board</h2>
          <div className="tablewrap">
            <table>
              <thead><tr><th className="num">#</th><th>Player</th><th>Alliance</th><th className="num">Score</th></tr></thead>
              <tbody>
                {e.rows.map((r) => (
                  <tr key={r.rank} className={r.tracked ? "tracked" : ""}>
                    <td className="num">{r.rank}</td>
                    <td>{r.tracked && r.uid ? <Link href={`/member/${r.uid}`}>{r.name}</Link> : r.name}</td>
                    <td><span className="rk">{r.abbr && r.abbr !== "?" ? `[${r.abbr}]` : <span className="zero">–</span>}</span></td>
                    <td className="num">{fmt(r.score)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <h2>By alliance</h2>
          <AllianceShareTable rows={e.alliances} />
        </section>
      </div>
    </>
  );
}
