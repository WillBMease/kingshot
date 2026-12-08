import { getReadiness, readinessInsights } from "@/lib/readiness";
import { Empty, Section } from "@/components/kit";
import { Insights } from "@/components/Insights";
import { ReadinessSection } from "@/components/ReadinessSection";
import { GearFocusSection } from "@/components/GearFocus";
import type { TabProps } from "./AllianceTabPage";

/** Heroes, gear, troops and leaderboard presence from the members' full profiles (our alliances only). */
export async function ReadinessTab({ alliance }: TabProps) {
  if (alliance.kind !== "tracked") return null;
  const r = await getReadiness(alliance.tag);
  if (!r) return <Empty card>No full profiles captured yet. They&apos;re collected once a day.</Empty>;
  const items = readinessInsights(r);
  return (
    <>
      {items.length > 0 && <Section title="Highlights"><Insights items={items} /></Section>}
      <ReadinessSection r={r} />
      <GearFocusSection rows={r.rows} />
    </>
  );
}
