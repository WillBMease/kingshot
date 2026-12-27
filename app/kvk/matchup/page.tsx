import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { KID } from "@/lib/config";
import { getKvk } from "@/lib/events";
import { getKingdomAge } from "@/lib/kingdomAge";
import { matchupInsights, oddsText } from "@/lib/kvkInsights";
import { getMatchup } from "@/lib/kvkMatchup";
import { getOutlook } from "@/lib/kvkOutlook";
import { Insights } from "@/components/Insights";
import { Empty, PageHeader, Placeholder, Section, Stat, StatGrid } from "@/components/kit";
import { EnemiesSection } from "@/components/KvkEnemies";
import { AlliancesSection, CastleSection, DepthSection, DuelSection, GridSection, KillersSection, MeasuresSection } from "@/components/KvkMatchup";
import { KvkTabs } from "@/components/KvkTabs";

export const metadata: Metadata = { title: "KvK matchup" };

export default function Page() {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="h-[420px]" /></>}>
      <Body />
    </Suspense>
  );
}

async function Body() {
  await connection();
  const k = await getKvk();
  const vs = k && !k.bye ? k.opponent : null;
  if (vs == null) return (
    <>
      <PageHeader title="KvK matchup" sub={<>Kingdom #{KID} has no opponent right now.</>} />
      <KvkTabs current="/kvk/matchup" />
      <EnemiesSection opponent={null} />
    </>
  );
  const [m, outlook, age] = await Promise.all([getMatchup(vs), getOutlook(vs), getKingdomAge(vs)]);
  const odds = outlook?.odds, best = m?.best.find((b) => b.n === 50), first = m?.alliances[0];
  const tu = age?.us?.by.troops?.value, tt = age?.me.by.troops?.value, troops = tu && tt ? tu / tt : null;
  return (
    <>
      <PageHeader title={<>#{KID} vs #{vs}</>} sub={<>KvK season {k!.season} · how the two kingdoms compare</>} />
      <KvkTabs current="/kvk/matchup" />
      <StatGrid cols={4}>
        <Stat label="Win preparation" value={odds ? oddsText(odds) : "–"} foot={odds ? "On strength, before any points" : "Needs last season's results"} />
        <Stat label="Strongest alliance" value={first ? <span className={first.ours ? "text-brand" : undefined}>[{first.abbr}]</span> : "–"} foot={first ? `${first.ours ? "Ours" : `#${vs}`}, of both kingdoms` : undefined} />
        <Stat label="Top 50 fighters" value={best ? <>{best.us}<span className="text-base font-normal text-muted-foreground"> of 50</span></> : "–"} foot={best ? `${best.them} are theirs` : undefined} />
        <Stat label="Elite enemies" value={m ? m.enemies.filter((e) => e.above < 5).length : "–"} foot="Would make our top 5" />
      </StatGrid>
      <Section title="The short version"><Insights items={matchupInsights(vs, m, outlook, age)} /></Section>
      {m ? <><DuelSection m={m} /><GridSection m={m} opponent={vs} /><AlliancesSection m={m} opponent={vs} /></>
        : <Empty card>Kingdom #{vs}&apos;s rosters haven&apos;t been collected yet. They&apos;re taken on the first KvK check of each day.</Empty>}
      <EnemiesSection opponent={vs} />
      {m && <KillersSection m={m} opponent={vs} />}
      <CastleSection troops={troops} opponent={vs} />
      {m && <DepthSection m={m} opponent={vs} />}
      {age && <MeasuresSection k={age} opponent={vs} />}
      {odds && (
        <Section title="Where the odds come from">
          <p className="text-[13px] text-muted-foreground">
            They compare us with {odds.pairs.toLocaleString("en-US")} finished pairs from season {outlook!.season}: how far apart each pair is now on four strengths,
            and who won the preparation phase. Strengths are today&apos;s rather than from the day they fought, and effort during the week matters a lot,
            so treat the number as a starting point.
          </p>
        </Section>
      )}
    </>
  );
}
