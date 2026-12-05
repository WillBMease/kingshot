import type { Readiness } from "@/lib/readiness";
import { when } from "@/lib/format";
import { Avatar } from "./Avatar";
import { ReadinessTable } from "./ReadinessTable";

/** Alliance-wide heroes, gear, troops and leaderboard presence from the latest full profiles. */
export function ReadinessSection({ r }: { r: Readiness }) {
  const maxUse = Math.max(...r.heroUsage.map((h) => h.count), 1);
  const maxTier = Math.max(...r.troopTiers.map((t) => t.count), 1);
  return (
    <>
      <section className="panel">
        <h2>Combat readiness</h2>
        <p className="sub panel-note">
          From full profiles captured {when(r.takenAt)}: {r.coverage.profiled} of {r.coverage.members} members,
          {" "}{r.coverage.gearVisible} showing governor gear. Click a column to sort.
        </p>
        <ReadinessTable rows={r.rows} />
      </section>

      <div className="breakdowns">
        <section className="panel">
          <h2>Defense heroes fielded</h2>
          <table>
            <thead><tr><th>Hero</th><th>Members using</th><th className="num">Avg excl</th><th className="num">Avg gear +</th></tr></thead>
            <tbody>
              {r.heroUsage.map((h) => (
                <tr key={h.name}>
                  <td><span className="member-link with-avatar"><Avatar src={h.icon} name={h.name} size={24} />{h.name}</span></td>
                  <td>
                    <div className="share">
                      <span className="share-bar"><span style={{ width: `${(h.count / maxUse) * 100}%` }} /></span>
                      <span className="num">{h.count}</span>
                    </div>
                  </td>
                  <td className="num">{h.avgExcl.toFixed(1)}</td>
                  <td className="num">+{h.avgEnh.toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>Troop tiers</h2>
          <table>
            <thead><tr><th>Best tier</th><th>Members</th></tr></thead>
            <tbody>
              {r.troopTiers.map((t) => (
                <tr key={t.label}>
                  <td><span className="rk">{t.label === "–" ? "Unknown" : t.label}</span></td>
                  <td>
                    <div className="share">
                      <span className="share-bar"><span style={{ width: `${(t.count / maxTier) * 100}%` }} /></span>
                      <span className="num">{t.count}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>Kingdom leaderboard presence</h2>
          <table>
            <thead><tr><th>Board</th><th className="num">Top 10</th><th className="num">Top 50</th><th className="num">Top 100</th><th>Best</th></tr></thead>
            <tbody>
              {r.topSpots.map((s) => (
                <tr key={s.board}>
                  <td>{s.board}</td>
                  <td className="num">{s.top10 || <span className="zero">0</span>}</td>
                  <td className="num">{s.top50 || <span className="zero">0</span>}</td>
                  <td className="num">{s.top100 || <span className="zero">0</span>}</td>
                  <td className="best">{s.best ? <><span className="num">#{s.best.rank}</span> {s.best.name}</> : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
