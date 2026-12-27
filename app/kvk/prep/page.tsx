import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getCalendar } from "@/lib/calendar";
import { getKvk } from "@/lib/events";
import { oddsText, percent } from "@/lib/kvkInsights";
import { getLive, getOutlook } from "@/lib/kvkOutlook";
import { prepDates, prepDayAt } from "@/lib/kvkPrep";
import { fmt } from "@/lib/format";
import { PageHeader, Placeholder, Section, Stat, StatGrid } from "@/components/kit";
import { DaysSection, LessonsSection, LiveNote, PointsTable, startsAt } from "@/components/KvkPrep";
import { KvkTabs } from "@/components/KvkTabs";
import { PrepCalculator } from "@/components/PrepCalculator";

export const metadata: Metadata = { title: "KvK prep guide" };

export default function Page() {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="h-[420px]" /></>}>
      <Body />
    </Suspense>
  );
}

async function Body() {
  await connection();
  const [k, { events, now }] = await Promise.all([getKvk(), getCalendar()]);
  const vs = k && !k.bye ? k.opponent : null;
  const [outlook, live] = await Promise.all([getOutlook(vs), getLive()]);
  const dates = prepDates(k?.days.find((d) => d.day === 1)?.beginAt, events), day = dates ? prepDayAt(dates, now) : null;
  const odds = outlook?.odds;
  return (
    <>
      <PageHeader title="KvK prep guide" sub={vs != null ? <>Season {k!.season} vs kingdom #{vs} · five days of points decide who attacks</> : <>Five days of points decide who attacks</>} />
      <KvkTabs current="/kvk/prep" />
      <StatGrid cols={4}>
        <Stat label={day != null && day > 0 ? "Preparation" : "Starts"} value={<span className="text-lg sm:text-xl">{!dates ? "–" : day === 0 ? startsAt(dates.start) : day! <= 5 ? `Day ${day} of 5` : "Finished"}</span>}
          foot={dates && !dates.known ? "Expected, from the game calendar" : undefined} />
        <Stat label="Battle day" value={<span className="text-lg sm:text-xl">{dates ? startsAt(dates.battle) : "–"}</span>} foot="When teleporting opens" />
        <Stat label="Our chance" value={live?.odds && live.day < 5 ? percent(live.odds.won / live.odds.n) : odds ? oddsText(odds) : "–"} foot={live?.odds ? `After ${live.day} of 5 days` : "From strength alone"} />
        <Stat label="Typical total" value={outlook?.typical ? fmt(outlook.typical.total) : "–"} foot="New kingdoms last season" />
      </StatGrid>
      {live && vs != null && <LiveNote live={live} opponent={vs} />}
      <DaysSection dates={dates} outlook={outlook} now={now} />
      <Section title="What are your savings worth?" description="Points for what you've saved, with each thing used on its best day."><PrepCalculator /></Section>
      {outlook && <LessonsSection o={outlook} />}
      <PointsTable />
      <Section title="Getting more out of it">
        <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-muted-foreground marker:text-border">
          <li>Start buildings, research and troops so they can be finished with speedups on the right day, instead of the day before.</li>
          <li>Keep upgrade points for the week: charms, governor gear and pets only score when the upgrade happens on a day that counts them.</li>
          <li>Short boosts that cut upgrade time last minutes, so trigger one right before a batch of upgrades.</li>
          <li>Points add up over all five days, so a lost day isn&apos;t lost: what you have left still counts.</li>
        </ul>
      </Section>
    </>
  );
}
