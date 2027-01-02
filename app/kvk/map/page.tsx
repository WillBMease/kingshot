// The opponent's kingdom as a map: every city we know, coloured by how good a target it is for one player
// or for the rallies their alliance can lead.
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { HOME, KID } from "@/lib/config";
import { getKvk } from "@/lib/events";
import { when } from "@/lib/format";
import { getFighters } from "@/lib/kvkFighters";
import { getEnemyCities } from "@/lib/kvkMap";
import { TC_RANGE } from "@/lib/kvkTargets";
import { Empty, PageHeader, Placeholder } from "@/components/kit";
import { KvkTabs } from "@/components/KvkTabs";
import { TargetMap } from "@/components/TargetMap";

export const metadata: Metadata = { title: "KvK target map" };

/** How many of an alliance's strongest members count as possible rally leaders. */
const LEADERS = 30;

export default function Page({ searchParams }: PageProps<"/kvk/map">) {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="aspect-square max-h-[80vh]" /></>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/kvk/map">["searchParams"] }) {
  await connection();
  const [k, sp] = await Promise.all([getKvk(), searchParams]);
  const vs = k && !k.bye ? k.opponent : null, f = vs != null ? await getFighters(vs) : null;
  const { cities, now } = vs != null && f ? await getEnemyCities(vs, f.list) : { cities: [], now: 0 };
  if (vs == null || !f || !cities.length) return (
    <>
      <PageHeader title="KvK target map" sub={vs == null ? <>Kingdom #{KID} has no opponent right now.</> : undefined} />
      <KvkTabs current="/kvk/map" />
      <Empty card>{vs == null ? "Once there's an opponent, this maps their cities and marks the ones worth attacking." : `Kingdom #${vs}'s cities haven't been collected yet. They're read on the first KvK check of each day.`}</Empty>
    </>
  );
  const uid = typeof sp.me === "string" ? Number(sp.me) : null;
  const me = (uid && f.list.find((x) => x.uid === uid && x.ours)) || null;
  const aid = me?.aid ?? HOME.aid;
  const slim = (x: (typeof f.list)[number]) => ({ uid: x.uid, name: x.name, tc: x.tc, score: x.score });
  // f.list is sorted by score, strongest first.
  const leaders = f.list.filter((x) => x.ours && x.aid === aid && x.tc != null).slice(0, LEADERS).map(slim);
  const seen = cities.map((c) => c.seenAt).sort();
  return (
    <>
      <PageHeader title={<>#{vs} target map</>} sub="Their cities, coloured by how good a target each one is" />
      <KvkTabs current="/kvk/map" />
      <TargetMap key={me?.uid ?? 0} cities={cities} me={me && slim(me)} unknown={!!uid && !me} leaders={leaders}
        abbr={f.sides.find((s) => s.aid === aid)?.abbr ?? HOME.tag} now={now} />
      <p className="mb-4 text-xs text-muted-foreground">
        Cities and shields were read between {when(seen[0])} and {when(seen[seen.length - 1])}, once a day, so scout before every march.
        Guides say battle points only count within {TC_RANGE} Town Center levels, and that a rally uses its leader&apos;s level.
        Strength is power, troops, hero gear and governor gear together (100 = the average of [{HOME.tag}]&apos;s ten strongest). It doesn&apos;t include reinforcements.
      </p>
    </>
  );
}
