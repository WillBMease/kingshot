// Our kingdom against others of the same age: how strong we are, where we're ahead or behind, what usually
// comes next, what won last KvK season, and the neighbours we may face.
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import { KID } from "@/lib/config";
import { METRICS, verdict } from "@/lib/kingdomNorm";
import { getAgeReport } from "@/lib/kingdomAge";
import { shortDay } from "@/lib/days";
import { Empty, PageHeader, Placeholder, Section, Stat, StatGrid } from "@/components/kit";
import { AgeChart } from "@/components/AgeChart";
import { Delta } from "@/components/Delta";
import { KingdomCompare } from "@/components/KingdomCompare";
import { AheadTable, KingdomRanking, LessonsView, MeasureTable, vsTypical } from "@/components/KingdomStrength";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata: Metadata = { title: "Kingdoms by age" };

async function open(form: FormData) {
  "use server";
  const kid = Number(form.get("kid"));
  redirect(Number.isSafeInteger(kid) && kid > 0 ? `/kingdoms/${kid}` : "/kingdoms");
}

export default function KingdomsPage() {
  return (
    <>
      <PageHeader back={{ href: "/kingdom", label: "Kingdom" }} title="Kingdoms by age" sub={<>How #{KID} compares with other kingdoms of the same age</>}
        actions={<form action={open} className="flex gap-2"><Input name="kid" inputMode="numeric" pattern="[0-9]+" required placeholder="Kingdom #" aria-label="Kingdom number" className="w-28" /><Button type="submit" variant="outline">Open</Button></form>} />
      <Suspense fallback={<><Placeholder className="h-24" /><Placeholder className="h-[400px]" /></>}><Age /></Suspense>
      <Suspense fallback={<Placeholder className="h-[400px]" />}><Neighbours /></Suspense>
    </>
  );
}

async function Neighbours() {
  await connection();
  return <KingdomCompare id="neighbours" />;
}

async function Age() {
  await connection();
  const r = await getAgeReport();
  if (!r) return <Empty card>No kingdom readings yet. They&apos;re collected with the daily snapshot.</Empty>;
  const { us } = r;
  const v = us.score != null ? verdict(us.score) : null;
  const judged = METRICS.flatMap((m) => (us.by[m.key] && m.key !== "kills" ? [{ ...m, j: us.by[m.key]! }] : [])).sort((a, b) => b.j.pct - a.j.pct);
  const best = judged[0], worst = judged.at(-1);
  return (
    <>
      <StatGrid cols={4}>
        <Stat label="Strength for our age" value={v ? <>{v.label}</> : "–"} foot={us.score != null ? <>{Math.round(us.score)} of 100, 50 is typical{us.was != null && <> · 2 weeks <Delta value={Math.round(us.score - us.was)} format={String} /></>}</> : "needs more kingdoms"} />
        <Stat label="Top 100 players" value={vsTypical(us.by.top_players?.ratio)} foot="vs a typical kingdom our age" />
        <Stat label="Strongest at" value={best ? vsTypical(best.j.ratio) : "–"} foot={best?.label} />
        <Stat label="Weakest at" value={worst ? vsTypical(worst.j.ratio) : "–"} foot={worst?.label} />
      </StatGrid>

      <Section title={<>#{KID} against the typical kingdom</>} description={<>We&apos;re {Math.floor(us.age)} days old. Based on {r.kingdoms.toLocaleString("en-US")} kingdoms, read {r.from === r.to ? shortDay(r.to) : `${shortDay(r.from)}–${shortDay(r.to)}`}.</>}>
        <AgeChart curves={r.curves} names={{ [KID]: `#${KID} (us)` }} />
      </Section>

      <Section flush title="Where we're ahead and behind" description={<>Against the {r.peers} kingdoms closest to our age, adjusted for the days between us. Bold measures make up the rating. Total power and active players are left out: MightPulse only counts players it has looked up, so those depend on the kingdom.</>}>
        <MeasureTable k={us} name="Us" />
      </Section>

      {r.ahead.length > 0 && (
        <Section flush title="What comes next" description="Where we'd be if we keep our current lead or gap, and what's typical at that age. It's a projection from older kingdoms as they are today, not a promise.">
          <AheadTable r={r} />
        </Section>
      )}

      {r.lessons && (
        <Section title={`What won KvK season ${r.lessons.season}`} description={<>{r.lessons.pairs.toLocaleString("en-US")} pairs, prep phase only (castle battle results aren&apos;t published). Strengths are from now, not from the day they fought, so treat these as a guide.</>}>
          <LessonsView l={r.lessons} />
        </Section>
      )}

      {r.rated > 1 && (
        <div className="grid gap-x-4 md:grid-cols-2">
          <Section flush className="self-start" title="Strongest for their age" description={<>Of {r.inSpan} kingdoms {r.span[0]}–{r.span[1]} days old.</>}><KingdomRanking rows={r.strongest} /></Section>
          <Section flush className="self-start" title="Weakest for their age" description="Same kingdoms, from the other end."><KingdomRanking rows={r.weakest} /></Section>
        </div>
      )}
    </>
  );
}
