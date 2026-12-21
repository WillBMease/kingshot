// The kingdom map: tracked members' cities (with shield and burn timers) and the outposts.
import { Suspense } from "react";
import { connection } from "next/server";
import { getMap } from "@/lib/map";
import { getOutpostActivity } from "@/lib/outpostHistory";
import { ALLIANCES } from "@/lib/config";
import { when } from "@/lib/format";
import { KingdomMap } from "@/components/KingdomMap";
import { OutpostControl } from "@/components/OutpostControl";
import { PageHeader, Placeholder } from "@/components/kit";

export const metadata = { title: "Map" };

export default function MapPage({ searchParams }: PageProps<"/map">) {
  return (
    <>
      <PageHeader title="Kingdom map" sub="Every city we can find in the kingdom, alliance territory and the outposts." />
      <Suspense fallback={<Placeholder className="aspect-square max-h-[80vh]" />}>
        <MapBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function MapBody({ searchParams }: { searchParams: PageProps<"/map">["searchParams"] }) {
  await connection();
  const [data, outposts, sp] = await Promise.all([getMap(), getOutpostActivity(), searchParams]);
  const raw = Array.isArray(sp.uid) ? sp.uid[0] : sp.uid;
  const focus = raw && /^\d+$/.test(raw) ? Number(raw) : null;
  const outAt = data.outposts[0]?.fetchedAt;
  return (
    <>
      <p className="mb-3 text-xs text-muted-foreground">
        {data.positionsAt
          ? <>Cities, shields and burns of every player found in the rosters and leaderboards, as of {when(data.positionsAt)} (refreshed every 6 hours).</>
          : <>Only [IXO] and [FLO] cities so far, from the daily profiles; everyone else appears after the first 6-hourly position pass.</>}
        {" "}Outposts {outAt ? `as of ${when(outAt)}, refreshed hourly` : "appear after the next hourly refresh"}.
      </p>
      <KingdomMap data={data} tags={ALLIANCES.map((a) => a.tag)} focus={focus} now={data.now}
        ownerSince={outposts.ownerSince} historySince={outposts.since} />
      <div className="mt-4"><OutpostControl data={outposts} /></div>
    </>
  );
}
