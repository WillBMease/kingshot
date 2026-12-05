import type { AllianceShare } from "@/lib/events";
import { fmt } from "@/lib/format";

/** Alliances on an event board: players placed, total score (bar), best rank. Tracked alliances highlighted. */
export function AllianceShareTable({ rows, limit }: { rows: AllianceShare[]; limit?: number }) {
  const shown = limit ? rows.filter((r, i) => i < limit || r.tracked) : rows;
  const max = Math.max(...rows.map((r) => r.score), 1);
  const total = rows.reduce((a, r) => a + r.score, 0) || 1;
  return (
    <table>
      <thead><tr><th>Alliance</th><th className="num">Players</th><th>Score share</th><th className="num">Best</th></tr></thead>
      <tbody>
        {shown.map((r) => (
          <tr key={r.abbr} className={r.tracked ? "tracked" : ""}>
            <td><span className="rk">{r.abbr === "?" ? "Unknown" : r.abbr === "No alliance" ? r.abbr : `[${r.abbr}]`}</span></td>
            <td className="num">{r.players}</td>
            <td>
              <div className="share">
                <span className="share-bar"><span style={{ width: `${(r.score / max) * 100}%` }} /></span>
                <span className="num">{fmt(r.score)} · {((r.score / total) * 100).toFixed(0)}%</span>
              </div>
            </td>
            <td className="num">#{r.best}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
