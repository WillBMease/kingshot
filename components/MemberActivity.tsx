import Link from "next/link";
import type { getMemberActivity } from "@/lib/events";
import { fmt } from "@/lib/format";

type Activity = Awaited<ReturnType<typeof getMemberActivity>>;

/** A member's event placements and KvK prep points. */
export function MemberActivity({ a, eventCount }: { a: Activity; eventCount: number }) {
  return (
    <div className="cols">
      <section className="panel">
        <h2>Event placements</h2>
        <p className="sub panel-note">On {a.events.length} of {eventCount} stored event boards (top 100 only).</p>
        {a.events.length ? (
          <table>
            <thead><tr><th>Event</th><th className="num">Kingdom rank</th><th className="num">Score</th></tr></thead>
            <tbody>
              {a.events.map((e) => {
                const [slug, dateKey] = e.eventId.split(":");
                return (
                  <tr key={e.eventId}>
                    <td><Link href={`/events/${slug}/${dateKey}`}>{e.short}</Link></td>
                    <td className="num">#{e.rank}</td>
                    <td className="num">{fmt(e.score)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="zero">Not in the top 100 of any stored event.</p>}
      </section>
      <section className="panel">
        <h2>KvK prep points</h2>
        {a.kvk.length ? (
          <table>
            <thead><tr><th>Season</th><th>Phase</th><th className="num">Rank</th><th className="num">Points</th></tr></thead>
            <tbody>
              {a.kvk.map((k) => (
                <tr key={`${k.season}-${k.phase}`}>
                  <td className="num" style={{ textAlign: "left" }}>{k.season}</td>
                  <td>{k.label}{!k.final && k.phase !== "overall" && <span className="zero"> (live)</span>}</td>
                  <td className="num">{k.rank != null ? `#${k.rank}` : "–"}</td>
                  <td className="num">{fmt(k.score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="zero">No KvK prep points recorded. They&apos;re collected with a Mighty key; see <Link href="/kvk">KvK</Link>.</p>}
      </section>
    </div>
  );
}
