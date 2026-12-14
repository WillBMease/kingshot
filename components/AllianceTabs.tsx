import Link from "next/link";
import { tabHref, type AllianceRef, type AllianceTab } from "@/lib/alliance-ref";

const LABEL: Record<AllianceTab, string> = {
  overview: "Overview", members: "Members", growth: "Growth", activity: "Activity",
  changes: "Changes", readiness: "Readiness", participation: "Participation", bear: "Bear Trap",
};

/** Which tabs an alliance has: profiles and event boards are ours only, activity needs hourly rosters. */
export function tabsFor(ref: AllianceRef, cadence: "hourly" | "daily", profiled = false): AllianceTab[] {
  if (ref.kind === "tracked") return ["overview", "members", "growth", "activity", "changes", "readiness", "participation", "bear"];
  const tabs: AllianceTab[] = cadence === "hourly" ? ["overview", "members", "growth", "activity", "changes"] : ["overview", "members", "growth", "changes"];
  return profiled ? [...tabs, "readiness"] : tabs;
}

/** Section tabs under an alliance's header (links, underline style; scrolls sideways on phones). */
export function AllianceTabs({ alliance: r, current, tabs, label }: { alliance: AllianceRef; current: AllianceTab; tabs: AllianceTab[]; label: string }) {
  return (
    <nav className="-mx-3 -mt-1 mb-5 flex gap-1 overflow-x-auto border-b px-3 [scrollbar-width:none] sm:mx-0 sm:px-0" aria-label={`${label} sections`}>
      {tabs.map((t) => (
        <Link key={t} href={tabHref(r, t)} aria-current={t === current ? "page" : undefined}
          className="-mb-px inline-flex h-10 flex-none items-center border-b-2 border-transparent px-3.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:border-brand aria-[current=page]:text-foreground">
          {LABEL[t]}
        </Link>
      ))}
    </nav>
  );
}
