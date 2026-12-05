import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getKingdom, type KingdomAlliance } from "@/lib/kingdom";
import { HOME } from "@/lib/config";
import { fmt, pct, when } from "@/lib/format";
import { Delta } from "@/components/Delta";
import { Sparkline, sharedDomain } from "@/components/Sparkline";

export const metadata: Metadata = { title: "Kingdom" };

export default function KingdomPage() {
  return (
    <Suspense fallback={<div className="skeleton" style={{ height: 400 }} />}>
      <Body />
    </Suspense>
  );
}

function Name({ a }: { a: KingdomAlliance }) {
  const label = <><span className="rk">[{a.abbr}]</span> {a.name}</>;
  return a.tracked ? <Link href={`/${a.abbr}`}>{label}</Link> : label;
}

async function Body() {
  await connection();
  const k = await getKingdom();
  if (!k) return <div className="panel empty">No kingdom board data yet. It&apos;s stored with each daily snapshot.</div>;

  const home = k.alliances.find((a) => a.home);
  const above = home?.rank ? k.alliances.find((a) => a.rank === home.rank! - 1) : undefined;
  const below = home?.rank ? k.alliances.find((a) => a.rank === home.rank! + 1) : undefined;
  const fastest = k.alliances.filter((a) => a.pct7 != null && (a.power ?? 0) > 0).sort((a, b) => b.pct7! - a.pct7!).slice(0, 3);
  const domain = sharedDomain(k.alliances.map((a) => a.series));
  const top10 = k.alliances.slice(0, 10).reduce((n, a) => n + (a.power ?? 0), 0);

  const kpis: [string, string, ReactNode][] = [
    [`[${HOME.tag}] rank`, home?.rank ? `#${home.rank}` : "–",
      home ? <>{pct(home.share ?? 0)} of top-30 power{home.rankWas && home.rankWas !== home.rank ? ` · was #${home.rankWas}` : ""}</> : "not in the top 30"],
    [above ? `Gap to #${above.rank} [${above.abbr}]` : below ? `Lead over #${below.rank}` : "Gap",
      above ? fmt(above.vsHome) : below ? fmt(-(below.vsHome ?? 0)) : "–",
      above ? "behind" : below ? <>ahead of [{below.abbr}]</> : ""],
    ["Top 30 combined", fmt(k.total), k.total7 != null ? <>7d <Delta value={k.total - k.total7} /></> : "no 7d baseline yet"],
    ["Top 10 share", pct(k.total ? (top10 / k.total) * 100 : 0), "of the top-30 power"],
  ];

  return (
    <>
      <header className="page">
        <h1>Kingdom #{k.kid}</h1>
        <span className="sub">Top 30 alliances by power · as of {when(k.takenAt)} · {k.days} day{k.days === 1 ? "" : "s"} of history</span>
      </header>

      <div className="kpis">
        {kpis.map(([label, value, foot]) => (
          <div key={label} className="kpi"><div className="label">{label}</div><div className="value">{value}</div><div className="foot">{foot}</div></div>
        ))}
      </div>

      {fastest.length > 0 && (
        <p className="note">
          Growing fastest over 7 days:{" "}
          {fastest.map((a, i) => <span key={a.aid}>{i > 0 && ", "}<strong>[{a.abbr}]</strong> {a.pct7! >= 0 ? "+" : ""}{a.pct7!.toFixed(1)}%</span>)}.
          {k.days < 7 && <> With {k.days} day{k.days === 1 ? "" : "s"} of history, 7d compares against the earliest snapshot.</>}
        </p>
      )}

      <section className="panel">
        <h2>Alliances</h2>
        <p className="sub panel-note">Trend lines share one scale, so steeper means faster growth. &quot;vs [{HOME.tag}]&quot; is the power gap to us.</p>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th className="num">#</th><th>Alliance</th><th className="num">Power</th><th className="num">1d</th>
                <th className="num">7d</th><th className="num">7d %</th><th className="num">Share</th>
                <th className="num">vs [{HOME.tag}]</th><th>Trend</th>
              </tr>
            </thead>
            <tbody>
              {k.alliances.map((a) => (
                <tr key={a.aid} className={a.home ? "ours" : a.tracked ? "sister" : ""}>
                  <td className="num">
                    {a.rank}
                    {a.rankWas != null && a.rank != null && a.rankWas !== a.rank && (
                      <> <span className={a.rank < a.rankWas ? "up" : "down"} title={`was #${a.rankWas}`}>{a.rank < a.rankWas ? "▲" : "▼"}</span></>
                    )}
                  </td>
                  <td><Name a={a} /></td>
                  <td className="num">{fmt(a.power)}</td>
                  <td className="num"><Delta value={a.d1} /></td>
                  <td className="num"><Delta value={a.d7} /></td>
                  <td className="num">{a.pct7 == null ? <span className="zero">–</span> : <span className={a.pct7 > 0 ? "up" : a.pct7 < 0 ? "down" : "zero"}>{a.pct7 > 0 ? "+" : ""}{a.pct7.toFixed(1)}%</span>}</td>
                  <td className="num">{a.share == null ? "–" : pct(a.share)}</td>
                  <td className="num">{a.home ? <span className="zero">us</span> : <Delta value={a.vsHome} />}</td>
                  <td><Sparkline points={a.series} domain={domain} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
