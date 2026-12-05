import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getKvk, type KvkRankRow } from "@/lib/events";
import { KID } from "@/lib/config";
import { readLastRun } from "@/lib/lastRun";
import { fmt, when } from "@/lib/format";
import { Avatar } from "@/components/Avatar";
import { Delta } from "@/components/Delta";

export const metadata: Metadata = { title: "KvK" };

export default function KvkPage({ searchParams }: PageProps<"/kvk">) {
  return (
    <Suspense fallback={<div className="skeleton" style={{ height: 400 }} />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}

function RankTable({ rows, players }: { rows: KvkRankRow[]; players: boolean }) {
  return (
    <div className="tablewrap">
      <table>
        <thead><tr><th className="num">#</th><th>{players ? "Player" : "Alliance"}</th><th>Kingdom</th><th className="num">Prep points</th>{players && <th className="num">Power</th>}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.entity} className={r.tracked ? "tracked" : ""}>
              <td className="num">{r.rank ?? r.pairRank ?? "–"}</td>
              <td>
                {players ? (
                  <span className="member-link with-avatar">
                    <Avatar src={r.avatar} name={r.name} size={24} />
                    <span>{r.tracked ? <Link href={`/member/${r.entity}`}>{r.name}</Link> : r.name}{r.abbr && <span className="gid"> [{r.abbr}]</span>}</span>
                  </span>
                ) : <><span className="rk">[{r.abbr}]</span> {r.name}</>}
              </td>
              <td><span className={r.ours ? "badge b-new" : "badge b-muted"}>{r.ours ? "● Us" : `#${r.kid ?? "?"}`}</span></td>
              <td className="num">{fmt(r.score)}</td>
              {players && <td className="num">{fmt(r.power)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/kvk">["searchParams"] }) {
  await connection();
  const [k, lastRun, sp] = await Promise.all([getKvk(), readLastRun("kvk"), searchParams]);

  if (!k) {
    return (
      <>
        <header className="page"><h1>KvK</h1></header>
        {lastRun && !lastRun.ok && <p className="alert" role="alert"><strong>Last KvK check failed:</strong> {lastRun.message}</p>}
        <section className="panel">
          <h2>Kingdom #{KID} isn&apos;t in a KvK yet</h2>
          <p>
            Our kingdom isn&apos;t eligible for the current KvK season. This page fills in on its own once a matchup is
            announced.
          </p>
          {lastRun?.ok && <p className="sub">Last checked {when(lastRun.at)}.</p>}
        </section>
      </>
    );
  }

  const phase = typeof sp.phase === "string" && k.players.has(sp.phase) ? sp.phase : k.phases.at(-1)?.phase ?? "overall";
  const players = k.players.get(phase) ?? [];
  const alliances = k.alliances.get(phase) ?? [];
  const phaseLabel = k.phases.find((p) => p.phase === phase)?.label ?? "Overall";
  const ourPlayers = players.filter((r) => r.ours).length;
  const lead = k.score != null && k.opponentScore != null ? k.score - k.opponentScore : null;

  return (
    <>
      <header className="page">
        <h1>KvK season {k.season}</h1>
        <span className="sub">{k.bye ? "Bye this season" : `vs kingdom #${k.opponent ?? "?"}`} · stage {k.stage ?? "–"} · updated {when(k.updatedAt)}</span>
      </header>
      {lastRun && !lastRun.ok && <p className="alert" role="alert"><strong>Last KvK check failed:</strong> {lastRun.message}</p>}

      {!k.bye && (
        <section className="panel">
          <div className="vs">
            <div className="side"><div className="label">#{KID} (us)</div><div className="value">{fmt(k.score)}</div></div>
            <div className="mid">vs</div>
            <div className="side"><div className="label">#{k.opponent ?? "?"}</div><div className="value">{fmt(k.opponentScore)}</div></div>
          </div>
          <p className="sub" style={{ textAlign: "center", marginTop: 8 }}>{lead != null && <>Lead: <Delta value={lead} /></>}</p>
          {k.days.length > 0 && (
            <table>
              <thead><tr><th>Prep day</th><th>Status</th><th className="num">Us</th><th className="num">#{k.opponent}</th><th className="num">Margin</th></tr></thead>
              <tbody>
                {k.days.map((d) => (
                  <tr key={d.day}>
                    <td>Day {d.name}</td>
                    <td>{d.status ?? "–"}</td>
                    <td className="num">{fmt(d.ours)}</td>
                    <td className="num">{fmt(d.theirs)}</td>
                    <td className="num"><Delta value={d.ours != null && d.theirs != null ? d.ours - d.theirs : null} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      <nav className="toolbar" aria-label="Prep phase">
        {k.phases.map((p) => (
          <Link key={p.phase} href={`/kvk?phase=${p.phase}`} className="chip" aria-pressed={p.phase === phase}>
            {p.label}{p.phase !== "overall" && <span className="n">{p.final ? "final" : "live"}</span>}
          </Link>
        ))}
      </nav>

      <div className="cols">
        <section className="panel">
          <h2>Player prep points · {phaseLabel}</h2>
          <p className="sub panel-note">
            {ourPlayers} of {players.length} players on this board are from #{KID}. Our tracked alliances are highlighted.
          </p>
          <RankTable rows={players} players />
        </section>
        <section className="panel">
          <h2>Alliance prep points · {phaseLabel}</h2>
          <RankTable rows={alliances} players={false} />
        </section>
      </div>
    </>
  );
}
