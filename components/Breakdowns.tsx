import type { BreakdownRow, Breakdowns as B } from "@/lib/stats";
import { fmt } from "@/lib/format";
import { Delta } from "./Delta";

const pct1 = (n: number) => n.toFixed(1) + "%";

function Table({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  return (
    <section className="panel breakdown">
      <h2>{title}</h2>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Group</th>
              <th className="num">Members</th>
              <th>Share of power</th>
              <th className="num" title="Average power per member">Avg</th>
              <th className="num" title="Average 7-day % growth of members in this group">7d avg</th>
              <th className="num" title="Members with no power change for 3+ days">Flat</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td><span className="rk">{r.label}</span></td>
                <td className="num">{r.count}</td>
                <td>
                  <div className="share" title={`${fmt(r.power)} total`}>
                    <span className="share-bar"><span style={{ width: `${Math.max(r.share * 100, 0.5)}%` }} /></span>
                    <span className="num">{(r.share * 100).toFixed(1)}%</span>
                  </div>
                </td>
                <td className="num">{fmt(r.avg)}</td>
                <td className="num"><Delta value={r.growth7} format={pct1} /></td>
                <td className="num">{r.flat ? <span className="badge b-warn">{r.flat}</span> : <span className="zero">0</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Breakdowns({ data }: { data: B }) {
  return (
    <div className="breakdowns">
      <Table title="By alliance rank" rows={data.byRank} />
      <Table title="By Town Center" rows={data.byTc} />
      <Table title="By power band" rows={data.byBand} />
    </div>
  );
}
