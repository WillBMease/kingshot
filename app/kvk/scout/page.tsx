import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { KID } from "@/lib/config";
import { getKvk } from "@/lib/events";
import { fmt } from "@/lib/format";
import { getFighters } from "@/lib/kvkFighters";
import { FOUGHT } from "@/lib/kvkMatchup";
import { TC_RANGE } from "@/lib/kvkTargets";
import { PlayerPicker } from "@/components/ComparePicker";
import { Empty, PageHeader, Placeholder, Section } from "@/components/kit";
import { HuntResult, ReportsSection, SoftSection } from "@/components/KvkScout";
import { KvkTabs } from "@/components/KvkTabs";

export const metadata: Metadata = { title: "KvK scouting" };

export default function Page({ searchParams }: PageProps<"/kvk/scout">) {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="h-[420px]" /></>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/kvk/scout">["searchParams"] }) {
  await connection();
  const [k, sp] = await Promise.all([getKvk(), searchParams]);
  const vs = k && !k.bye ? k.opponent : null, f = vs != null ? await getFighters(vs) : null;
  if (vs == null || !f) return (
    <>
      <PageHeader title="KvK scouting" sub={vs == null ? <>Kingdom #{KID} has no opponent right now.</> : undefined} />
      <KvkTabs current="/kvk/scout" />
      <Empty card>{vs == null ? "Once there's an opponent, this shows who each of us should attack or avoid." : `Kingdom #${vs}'s rosters haven't been collected yet. They're taken on the first KvK check of each day.`}</Empty>
    </>
  );
  const uid = typeof sp.me === "string" ? Number(sp.me) : null, me = uid ? f.list.find((x) => x.uid === uid) : null;
  const foes = f.list.filter((x) => !x.ours), quick = f.list.filter((x) => x.ours).slice(0, 4);
  return (
    <>
      <PageHeader title={<>Scouting #{vs}</>} sub="Who to attack, who to avoid, and what each of their alliances brings" />
      <KvkTabs current="/kvk/scout" />
      <Section title="Find your targets" description={<>Pick a player to see who on the other side they should beat. Guides say battle points only count against players within {TC_RANGE} Town Center levels, so only those are listed.</>}>
        <PlayerPicker to="/kvk/scout?me=" placeholder="Your name or ID" label="Find a player" />
        {uid && !me && <p className="mt-3 text-[13px] text-muted-foreground">That player isn&apos;t in either kingdom&apos;s top alliances, so there&apos;s nothing to compare yet.</p>}
        {!uid && <p className="mt-3 text-[13px] text-muted-foreground">For example {quick.map((q, i) => <span key={q.uid}>{i > 0 && ", "}<Link href={`/kvk/scout?me=${q.uid}`} scroll={false} className="text-foreground underline underline-offset-2">{q.name}</Link></span>)}.</p>}
        {me && <HuntResult me={me} all={f.list} />}
      </Section>
      <ReportsSection sides={f.sides} foes={foes} opponent={vs} fought={FOUGHT} />
      <SoftSection foes={foes} />
      <p className="mb-4 text-xs text-muted-foreground">Rosters are read once a day, so check a target in the game before you march. &ldquo;Fought&rdquo; is {fmt(FOUGHT).replace(".0", "")} kills or more in the last week.</p>
    </>
  );
}
