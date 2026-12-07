// A player's recorded events as a vertical timeline, grouped by day, newest first.
import Link from "next/link";
import {
  ArrowDown, ArrowRightLeft, ArrowUp, Building2, Crown, Eye, LogIn, LogOut, MapPin, PenLine, Shuffle, Sparkles,
} from "lucide-react";
import type { Part, TimelineEvent, TimelineKind } from "@/lib/timeline";
import { cn } from "@/lib/utils";
import { Section } from "./kit";

const KIND: Record<TimelineKind, { icon: typeof Eye; tone: string; label: string }> = {
  seen: { icon: Eye, tone: "text-muted-foreground", label: "First seen" },
  joined: { icon: LogIn, tone: "text-good", label: "Joined" },
  left: { icon: LogOut, tone: "text-bad", label: "Left" },
  moved: { icon: ArrowRightLeft, tone: "text-info", label: "Switched alliance" },
  name: { icon: PenLine, tone: "text-foreground", label: "Rename" },
  promoted: { icon: ArrowUp, tone: "text-good", label: "Promotion" },
  demoted: { icon: ArrowDown, tone: "text-bad", label: "Demotion" },
  tc: { icon: Building2, tone: "text-brand", label: "Town Center" },
  city: { icon: MapPin, tone: "text-info", label: "City moved" },
  vip: { icon: Crown, tone: "text-brand", label: "VIP" },
  hero: { icon: Sparkles, tone: "text-[#b388eb]", label: "Hero upgrade" },
  lineup: { icon: Shuffle, tone: "text-muted-foreground", label: "Lineup change" },
};
const FOLD = 14;

function Text({ parts }: { parts: Part[] }) {
  return parts.map((p, i) =>
    typeof p === "string" ? <span key={i}>{p}</span>
      : p.href ? <Link key={i} href={p.href} className="font-mono font-semibold hover:underline hover:underline-offset-2">{p.label}</Link>
      : <span key={i} className="font-mono font-semibold">{p.label}</span>);
}

function Event({ e }: { e: TimelineEvent }) {
  const k = KIND[e.kind];
  const Icon = k.icon;
  return (
    <li className="relative flex gap-3 pb-3 last:pb-0">
      <span className={cn("relative z-10 mt-0.5 flex size-6 flex-none items-center justify-center rounded-full border bg-card", k.tone)} title={k.label}>
        <Icon className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 pt-0.5 text-sm">
        <div><Text parts={e.parts} /></div>
        {e.details?.length ? (
          <ul className="mt-0.5 text-xs text-muted-foreground">
            {e.details.map((d, i) => <li key={i}>{d}</li>)}
          </ul>
        ) : null}
      </div>
    </li>
  );
}

function Days({ events }: { events: TimelineEvent[] }) {
  const days = new Map<string, TimelineEvent[]>();
  for (const e of events) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return [...days].map(([day, list]) => (
    <div key={day} className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[6.5rem_1fr]">
      <div className="pt-1 font-mono text-xs text-muted-foreground tabular-nums">{day}</div>
      {/* the rail: a line behind the icons */}
      <ol className="relative pb-4 before:absolute before:top-1 before:bottom-0 before:left-3 before:w-px before:bg-border">
        {list.map((e, i) => <Event key={i} e={e} />)}
      </ol>
    </div>
  ));
}

export function PlayerTimeline({ events, since }: { events: TimelineEvent[]; since: string | null }) {
  const counts = new Map<TimelineKind, number>();
  for (const e of events) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  const summary = (["moved", "joined", "left", "name", "promoted", "demoted", "tc", "city", "vip", "hero"] as TimelineKind[])
    .filter((k) => counts.get(k)).map((k) => `${counts.get(k)} ${KIND[k].label.toLowerCase()}${counts.get(k)! > 1 && k !== "vip" ? "s" : ""}`);
  const head = events.slice(0, FOLD), rest = events.slice(FOLD);
  return (
    <Section title="Timeline"
      description={events.length > 1
        ? <>Everything we recorded{since ? ` since ${since}` : ""}: {summary.join(" · ") || "no changes yet"}.</>
        : <>Changes show up here as we see them: alliance moves, renames, rank changes, Town Center and VIP levels, city moves and hero upgrades.</>}>
      <Days events={head} />
      {rest.length > 0 && (
        <details className="group/more">
          <summary className="cursor-pointer list-none text-[13px] text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            <span className="group-open/more:hidden">Show {rest.length} older event{rest.length === 1 ? "" : "s"}</span>
            <span className="hidden group-open/more:inline">Hide older events</span>
          </summary>
          <div className="mt-3"><Days events={rest} /></div>
        </details>
      )}
    </Section>
  );
}
