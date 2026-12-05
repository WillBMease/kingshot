import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { findAlliance } from "@/lib/config";
import { getAllianceSummaries, getDashboard } from "@/lib/stats";
import { readLastRun } from "@/lib/lastRun";
import { fmt, when } from "@/lib/format";
import { Delta } from "@/components/Delta";
import { TrendChart } from "@/components/TrendChart";
import { MembersTable } from "@/components/MembersTable";
import { Avatar } from "@/components/Avatar";
import { AllianceSwitcher } from "@/components/AllianceSwitcher";
import { Insights } from "@/components/Insights";
import { Breakdowns } from "@/components/Breakdowns";
import { ReadinessSection } from "@/components/ReadinessSection";
import { getReadiness, readinessInsights } from "@/lib/readiness";
import { AllianceTabs } from "@/components/AllianceTabs";

export default function AlliancePage({ params }: PageProps<"/[tag]">) {
  return (
    <Suspense fallback={<><div className="skeleton" /><div className="skeleton" style={{ height: 400 }} /></>}>
      <Dashboard params={params} />
    </Suspense>
  );
}

async function Dashboard({ params }: { params: PageProps<"/[tag]">["params"] }) {
  const { tag: raw } = await params;
  const alliance = findAlliance(decodeURIComponent(raw));
  if (!alliance) notFound();
  await connection(); // read the database at request time, not at build time

  const [d, summaries, readiness, lastRun] = await Promise.all([
    getDashboard(alliance.tag), getAllianceSummaries(), getReadiness(alliance.tag), readLastRun("snapshot")]);
  const failed = lastRun && !lastRun.ok ? (
    <p className="alert" role="alert">
      <strong>Last snapshot attempt failed</strong> ({when(lastRun.at)}): {lastRun.message}
    </p>
  ) : null;
  const switcher = <AllianceSwitcher alliances={summaries} current={alliance.tag} />;

  if (!d) {
    return (
      <>
        {switcher}
        {failed}
        <div className="panel empty">
          No snapshots of [{alliance.tag}] yet. Run <code>npm run snapshot</code> to take the first one.
        </div>
      </>
    );
  }

  const growing = d.members.filter((m) => (m.d7 ?? 0) > 0).length;
  const flat3 = d.members.filter((m) => (m.flatDays ?? 0) >= 3).length;
  const flat7 = d.members.filter((m) => (m.flatDays ?? 0) >= 7).length;
  const kpis: [string, React.ReactNode, React.ReactNode][] = [
    ["Alliance power", fmt(d.power), <><Delta value={d.power7} /> since {d.base7}</>],
    ["Members", d.count, `+${d.joined7} joined · −${d.left7} left (7d)`],
    ["Kingdom rank", d.powerRank ? `#${d.powerRank}` : "–", "by alliance power"],
    ["Growing this week", `${growing}/${d.members.length}`, "members with 7d power gain"],
    ["No growth 3d+", flat3, `${flat7} flat for 7+ days`],
  ];

  return (
    <>
      {switcher}
      <header className="page">
        <h1><span className="tag">[{d.tag}]</span> {d.name}</h1>
        <span className="sub">
          Kingdom #{d.kid} · updated {when(d.takenAt)} · {d.series.length} day{d.series.length === 1 ? "" : "s"} of history
        </span>
      </header>
      <AllianceTabs tag={d.tag} current="overview" />

      {failed}
      {!failed && d.ageHours > 30 && (
        <p className="alert" role="alert">
          <strong>No new snapshot for {Math.floor(d.ageHours / 24)}d {Math.round(d.ageHours % 24)}h.</strong>{" "}
          The scheduled snapshot job may not be running.
        </p>
      )}

      {d.historyDays < 7 && (
        <p className="note">
          Tracking started {when(d.firstAt)}. The 7- and 30-day numbers compare against the earliest
          snapshot until there&apos;s enough history, and flat-power flags need at least two days.
        </p>
      )}

      <section className="kpis">
        {kpis.map(([label, value, foot]) => (
          <div className="kpi" key={label}>
            <div className="label">{label}</div>
            <div className="value">{value}</div>
            <div className="foot">{foot}</div>
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Insights</h2>
        <Insights items={[...d.insights, ...(readiness ? readinessInsights(readiness) : [])]} />
      </section>

      <section className="panel">
        <h2>Alliance power</h2>
        <TrendChart
          label="Alliance power by day"
          emptyText="The trend line appears after the second daily snapshot."
          points={d.series.filter((s) => s.power != null).map((s) => ({
            date: s.date, value: s.power!, note: `${s.count} members`,
          }))}
        />
      </section>

      <section className="panel">
        <h2>Members</h2>
        <MembersTable members={d.members} fileStem={`${d.tag}-${d.series[d.series.length - 1].date}`} />
      </section>

      <Breakdowns data={d.breakdowns} />

      {readiness && <ReadinessSection r={readiness} />}

      <div className="cols">
        <section className="panel">
          <h2>Kingdom alliances</h2>
          <div className="tablewrap">
            {d.board.length ? (
              <table>
                <thead><tr><th className="num">#</th><th>Alliance</th><th className="num">Power</th><th className="num">7d</th></tr></thead>
                <tbody>
                  {d.board.map((r) => (
                    <tr key={`${r.rank}-${r.abbr}`} className={r.ours ? "ours" : r.tracked ? "sister" : ""}>
                      <td className="num">
                        {r.rank}
                        {r.rankWas != null && r.rank != null && r.rankWas !== r.rank && (
                          <> <span className={r.rank < r.rankWas ? "up" : "down"} title={`was #${r.rankWas}`}>
                            {r.rank < r.rankWas ? "▲" : "▼"}</span></>
                        )}
                      </td>
                      <td>
                        {r.tracked && !r.ours
                          ? <Link href={`/${r.abbr}`}><span className="rk">[{r.abbr}]</span> {r.name}</Link>
                          : <><span className="rk">[{r.abbr}]</span> {r.name}</>}
                      </td>
                      <td className="num">{fmt(r.score)}</td>
                      <td className="num"><Delta value={r.d7} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <div className="empty">No kingdom board data yet.</div>}
          </div>
        </section>

        <section className="panel">
          <h2>Left in the last 30 days</h2>
          <div className="tablewrap">
            {d.left.length ? (
              <table>
                <thead><tr><th>Member</th><th className="num">Power</th><th className="num">Last seen</th><th>Now</th></tr></thead>
                <tbody>
                  {d.left.map((m) => (
                    <tr key={m.uid}>
                      <td>
                        <Link href={`/member/${m.uid}`} className="member-link with-avatar">
                          <Avatar src={m.avatar} name={m.name} size={28} />
                          <span><div className="name">{m.name}</div><div className="gid">{m.gid ?? ""}</div></span>
                        </Link>
                      </td>
                      <td className="num">{fmt(m.power)}</td>
                      <td className="num">{m.lastSeen}</td>
                      <td>{m.nowIn ? <Link href={`/${m.nowIn}`} className="badge b-new">→ {m.nowIn}</Link> : <span className="zero">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <div className="empty">Nobody has left since tracking started.</div>}
          </div>
        </section>
      </div>
    </>
  );
}
