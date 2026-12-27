import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { logout } from "@/app/login/actions";
import { TeamsSection } from "@/components/KvkTeams";
import { EnemiesSection } from "@/components/KvkEnemies";
import { KvkPlanner } from "@/components/KvkPlanner";
import { Empty, PageHeader, Placeholder, Section, Tag } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { HOME, KID } from "@/lib/config";
import { db } from "@/lib/db";
import { getKvk } from "@/lib/events";
import { emptyPlan, fill, withoutGone } from "@/lib/kvkPlan";
import { getPlanMembers, loadPlan } from "@/lib/kvkStore";
import { isOfficer, officerSetUp } from "@/lib/officer";

export const metadata: Metadata = { title: "KvK plan", robots: { index: false } };

const back = { href: "/kvk", label: "KvK" };

export default function Page() {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="h-[420px]" /></>}>
      <Body />
    </Suspense>
  );
}

/** Names of players who left since the plan was saved. */
async function namesOf(uids: number[]): Promise<string[]> {
  if (!uids.length) return [];
  const { rows } = await (await db()).query<{ uid: string; name: string }>(
    `SELECT DISTINCT ON (uid) uid, nick_name AS name FROM roster.member_snapshots
     WHERE uid = ANY($1::bigint[]) AND nick_name IS NOT NULL ORDER BY uid, snapshot_id DESC`, [uids]);
  const name = new Map(rows.map((r) => [Number(r.uid), r.name]));
  return uids.map((u) => name.get(u) ?? String(u));
}

async function Body() {
  await connection();
  if (!officerSetUp()) return <><PageHeader title="KvK plan" back={back} /><Empty card>Officer sign-in isn&apos;t set up yet.</Empty></>;
  if (!(await isOfficer())) redirect(`/login?next=${encodeURIComponent("/kvk/plan")}`);

  const [members, stored, k] = await Promise.all([getPlanMembers(HOME.tag), loadPlan(HOME.tag), getKvk()]);
  const known = stored && withoutGone(stored.plan, new Set(members.map((m) => m.uid)));
  const gone = known ? await namesOf(known.gone) : [];
  const vs = k && !k.bye && k.opponent != null ? k.opponent : null;

  return (
    <>
      <PageHeader back={back} title={<><Tag>{HOME.tag}</Tag> KvK plan</>}
        sub={vs ? <>Season {k!.season} · vs kingdom #{vs}</> : <>No opponent yet for kingdom #{KID}. You can plan ahead.</>}
        actions={<form action={logout}><Button type="submit" variant="ghost" size="sm">Sign out</Button></form>} />
      {!members.length ? <Empty card>No members to plan with yet.</Empty> : (
        <KvkPlanner tag={HOME.tag} members={members} gone={gone}
          stored={stored && known ? { plan: known.plan, version: stored.version, savedAt: stored.savedAt } : null}
          suggestion={fill(emptyPlan(), members)} />
      )}
      {vs != null && <Suspense fallback={<Placeholder className="h-64" />}><TeamsSection opponent={vs} /></Suspense>}
      <Section title="Battle day">
        <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-muted-foreground marker:text-border">
          <li>Teleporting to the other kingdom opens at 10:00 UTC and the castle fight starts at 12:00 UTC. The kingdom that wins the prep days attacks.</li>
          <li>Guides say holding it for two and a half hours in a row wins early. The king was named at 18:00 UTC in all 71 past battles we checked, so plan to stay until then.</li>
          <li>A player can only be in one building at a time, so nobody is in two rallies here. Joining a rally drops your shield.</li>
          <li>Holding turrets makes our troops in the castle hit harder: +8%, +12%, +15% or +20% for one to four of them.</li>
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          These, and the heroes and troop mixes above, come from community guides (
          <a className="underline underline-offset-2" href="https://kingshotmastery.com/guides/kingshot-kingdom-of-power-guide" target="_blank" rel="noreferrer">KvK</a>,{" "}
          <a className="underline underline-offset-2" href="https://kingshotmastery.com/guides/kingshot-castle-battle-guide" target="_blank" rel="noreferrer">castle battle</a>
          ), not from the game itself.
        </p>
      </Section>
      <EnemiesSection opponent={vs} />
    </>
  );
}
