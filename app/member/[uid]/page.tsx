import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getMemberHistory } from "@/lib/stats";
import { getMemberProfile } from "@/lib/readiness";
import { MemberProfileSections } from "@/components/MemberProfileSections";
import { fmt } from "@/lib/format";
import { Delta } from "@/components/Delta";
import { TrendChart } from "@/components/TrendChart";
import { Avatar } from "@/components/Avatar";
import { getMemberActivity, listEvents } from "@/lib/events";
import { MemberActivity } from "@/components/MemberActivity";

export default function MemberPage({ params }: PageProps<"/member/[uid]">) {
  return (
    <>
      <Suspense fallback={<><div className="skeleton" /><div className="skeleton" style={{ height: 300 }} /></>}>
        <Member params={params} />
      </Suspense>
    </>
  );
}

async function Member({ params }: { params: PageProps<"/member/[uid]">["params"] }) {
  const { uid } = await params;
  await connection();
  const id = Number(uid);
  const [m, profile, activity, events] = await Promise.all([
    getMemberHistory(id), getMemberProfile(id),
    Number.isSafeInteger(id) ? getMemberActivity(id) : null, listEvents()]);
  if (!m) notFound();

  const pts = m.history.filter((h) => h.power != null);
  const firstPt = pts[0], lastPt = pts[pts.length - 1];
  const daysTracked = pts.length;
  const gain = firstPt && lastPt && firstPt !== lastPt ? lastPt.power! - firstPt.power! : null;
  const cur = m.current;
  const lastTag = [...m.history].reverse().find((h) => h.tag)?.tag ?? null;
  const tags = [...new Set(m.history.map((h) => h.tag).filter(Boolean))];

  const kpis: [string, React.ReactNode, React.ReactNode][] = [
    ["Power", fmt(cur?.power ?? lastPt?.power), <><Delta value={gain} /> over {daysTracked} day{daysTracked === 1 ? "" : "s"}</>],
    ["Alliance", m.currentTag ? `[${m.currentTag}]` : "–", cur
      ? (cur.alliance_rank != null ? `R${cur.alliance_rank}` : "rank unknown") + (tags.length > 1 ? ` · also tracked in ${tags.filter((t) => t !== m.currentTag).join(", ")}` : "")
      : `not in a tracked alliance (last in ${lastTag ?? "–"})`],
    ["Power position", m.allianceRankByPower ? `#${m.allianceRankByPower}` : "–", m.currentTag ? `of ${m.allianceSize} in [${m.currentTag}]` : "–"],
    ["Town Center", cur?.town_center_level ?? lastPt?.tc ?? "–", firstPt?.tc != null && lastPt?.tc != null && lastPt.tc > firstPt.tc ? `up from ${firstPt.tc}` : "no change tracked"],
    ["Kills", fmt(cur?.kills ?? lastPt?.kills), <><Delta value={firstPt?.kills != null && lastPt?.kills != null && firstPt !== lastPt ? lastPt.kills - firstPt.kills : null} /> tracked</>],
  ];

  // newest first, with day-over-day change; runs of days outside the alliance collapse into one row
  type Row = (typeof m.history)[number] & { dPower: number | null; until?: string };
  const rows: Row[] = [];
  m.history.forEach((h, i) => {
    const prev = m.history[i - 1];
    const last = rows[rows.length - 1];
    if (!h.inAlliance && last && !last.inAlliance) { last.until = h.date; return; }
    rows.push({ ...h, dPower: prev?.power != null && h.power != null ? h.power - prev.power : null });
  });
  rows.reverse();

  return (
    <>
      <Link href={`/${m.currentTag ?? lastTag ?? ""}`} className="back">← [{m.currentTag ?? lastTag}] members</Link>
      <header className="page profile">
        <Avatar src={m.avatar} name={m.name} size={56} />
        <div>
          <h1>{m.name}</h1>
          <span className="sub">
            Governor ID {m.gid ?? "unknown"}{" "}
            {!cur && <span className="badge b-muted">Not in a tracked alliance</span>}
          </span>
        </div>
      </header>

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
        <h2>Power history</h2>
        <TrendChart
          label={`${m.name} power by day`}
          emptyText="The trend line appears after the second daily snapshot."
          points={pts.map((h) => ({ date: h.date, value: h.power!, note: h.tc != null ? `TC${h.tc}` : undefined }))}
        />
      </section>

      {activity && <MemberActivity a={activity} eventCount={events.length} />}

      {profile
        ? <MemberProfileSections p={profile} />
        : <section className="panel"><h2>Heroes &amp; gear</h2><p className="zero">No full profile captured for this member yet. It&apos;s collected with each daily snapshot.</p></section>}

      <section className="panel">
        <h2>Daily log</h2>
        <div className="tablewrap">
          <table>
            <thead>
              <tr><th>Date</th><th>Alliance</th><th className="num">Power</th><th className="num">Change</th><th className="num">TC</th><th className="num">Kills</th><th>Rank</th></tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.date}>
                  <td className="num" style={{ textAlign: "left" }}>{h.until ? `${h.date} – ${h.until}` : h.date}</td>
                  {h.inAlliance ? <>
                    <td><Link href={`/${h.tag}`} className="rk">[{h.tag}]</Link></td>
                    <td className="num">{fmt(h.power)}</td>
                    <td className="num"><Delta value={h.dPower} /></td>
                    <td className="num">{h.tc ?? "–"}</td>
                    <td className="num">{fmt(h.kills)}</td>
                    <td><span className="rk">{h.rank != null ? `R${h.rank}` : "–"}</span></td>
                  </> : <td colSpan={6}><span className="badge b-muted">Not in a tracked alliance</span></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
