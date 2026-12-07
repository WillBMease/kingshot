import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { tabHref } from "@/lib/alliance-ref";
import { CHANGE_LABEL, CHANGE_TYPES, getChanges, type ChangeEvent, type ChangeType } from "@/lib/history";
import { cn } from "@/lib/utils";
import { Empty, Section } from "@/components/kit";
import { Avatar } from "@/components/Avatar";
import type { TabProps } from "./AllianceTabPage";

const KIND: Record<ChangeEvent["kind"], string> = {
  joined: "Joined", returned: "Came back", left: "Left", name: "Renamed", promoted: "Promoted",
  demoted: "Demoted", tc: "Town Center", alliance: "Alliance renamed",
};
const SHOWN = 12;

/** Everything that changed in the roster, day by day since tracking began, filterable by kind. */
export async function ChangesTab({ alliance, sp }: TabProps) {
  const log = await getChanges(alliance);
  const type = CHANGE_TYPES.find((k) => k === sp.type) ?? null;
  const days = log.days
    .map((d) => ({ ...d, events: type ? d.events.filter((e) => e.type === type) : d.events }))
    .filter((d) => d.events.length);
  const all = Object.values(log.totals).reduce((a, b) => a + b, 0);
  const href = (t: ChangeType | null) => (t ? `${tabHref(alliance, "changes")}?type=${t}` : tabHref(alliance, "changes"));

  return (
    <>
      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Filter changes">
        {([null, ...CHANGE_TYPES] as (ChangeType | null)[]).filter((t) => !t || log.totals[t] || t === type).map((t) => (
          <Link key={t ?? "all"} href={href(t)} aria-current={t === type ? "page" : undefined} scroll={false}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-xs text-muted-foreground hover:text-foreground aria-[current=page]:border-info aria-[current=page]:bg-info-soft aria-[current=page]:text-info">
            {t ? CHANGE_LABEL[t] : "Everything"}
            <span className="font-mono text-[11px]">{t ? log.totals[t] : all}</span>
          </Link>
        ))}
      </nav>

      {!days.length ? (
        <Empty card>
          {log.days.length
            ? "Nothing of this kind since tracking began."
            : `Changes show up once there are two days of rosters${log.firstDay ? ` (tracking started ${log.firstDay})` : ""}.`}
        </Empty>
      ) : days.map((d) => (
        <Section key={d.day} title={d.day} description={summary(d.events, d.since)}>
          <EventList events={d.events.slice(0, SHOWN)} />
          {d.events.length > SHOWN && (
            <details className="group">
              <summary className="mt-1 inline-flex cursor-pointer list-none items-center gap-1 py-1 text-xs text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">{d.events.length - SHOWN} more</span>
                <span className="hidden group-open:inline">Show fewer</span>
                <ChevronDown aria-hidden className="size-3.5 group-open:rotate-180" />
              </summary>
              <EventList events={d.events.slice(SHOWN)} />
            </details>
          )}
        </Section>
      ))}
    </>
  );
}

function summary(events: ChangeEvent[], since: string) {
  const n = (k: ChangeEvent["kind"][]) => events.filter((e) => k.includes(e.kind)).length;
  const parts = ([
    [n(["joined", "returned"]), "joined", "joined"], [n(["left"]), "left", "left"],
    [n(["promoted", "demoted"]), "rank change", "rank changes"],
    [n(["tc"]), "Town Center upgrade", "Town Center upgrades"], [n(["name"]), "rename", "renames"],
  ] as const).filter(([c]) => c).map(([c, one, many]) => `${c} ${c === 1 ? one : many}`);
  return `${parts.join(" · ") || "Alliance renamed"} (since ${since})`;
}

function EventList({ events }: { events: ChangeEvent[] }) {
  return (
    <ul className="grid gap-x-8 gap-y-0.5 text-[13px] md:grid-cols-2">
      {events.map((e, i) => (
        <li key={`${e.kind}-${e.uid}-${i}`} className="flex min-w-0 items-center gap-2 py-0.5">
          <span className={cn("w-20 flex-none text-[11px] tracking-wide text-muted-foreground uppercase",
            e.kind === "left" && "text-bad", (e.kind === "joined" || e.kind === "returned") && "text-good")}>{KIND[e.kind]}</span>
          {e.uid != null ? (
            <Link href={`/member/${e.uid}`} className="group flex min-w-0 items-center gap-2">
              <Avatar src={e.avatar} name={e.name} size={20} />
              <span className="truncate group-hover:underline group-hover:underline-offset-2">{e.name}</span>
            </Link>
          ) : <span className="truncate font-medium">{e.name}</span>}
          <span aria-hidden className="min-w-4 flex-1 translate-y-[3px] border-b border-dotted border-border" />
          <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{e.note}</span>
        </li>
      ))}
    </ul>
  );
}
