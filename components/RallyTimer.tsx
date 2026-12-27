"use client";

import { useEffect, useState } from "react";
import { launches, soonest } from "@/lib/kvkPlan";
import { cn } from "@/lib/utils";
import { Section } from "./kit";
import { Button } from "./ui/button";

const clock = (ms: number) => new Date(ms).toISOString().slice(11, 19);
const left = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const FIELD = "h-10 rounded-lg border border-input bg-well px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";
const LABEL = "mb-1 block text-[13px] text-muted-foreground";

/** Counts down to when each castle attack has to be opened so they land right after one another. */
export function RallyTimer({ rallies }: { rallies: { team: number; leader: string; march: number | null }[] }) {
  const [now, setNow] = useState<number | null>(null);
  const [gather, setGather] = useState(5);
  const [gap, setGap] = useState(1);
  const [landAt, setLandAt] = useState<number | null>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);

  const ready = rallies.flatMap((r) => (r.march != null ? [{ team: r.team, march: r.march }] : []));
  const missing = rallies.filter((r) => r.march == null);
  const plan = landAt != null && ready.length ? launches(ready, landAt, gather, gap) : [];
  const leader = new Map(rallies.map((r) => [r.team, r.leader]));

  return (
    <Section title="Land the attacks together"
      description="Each leader's march takes a different time. This says when each one has to open their rally so they hit one after another, in the order listed.">
      <div className="flex flex-wrap items-end gap-3">
        <label><span className={LABEL}>Rally gathers for</span>
          <select className={FIELD} value={gather} onChange={(e) => { setGather(Number(e.target.value)); setLandAt(null); }}>
            {[1, 3, 5].map((n) => <option key={n} value={n}>{n} min</option>)}
          </select></label>
        <label><span className={LABEL}>Gap between hits</span>
          <select className={FIELD} value={gap} onChange={(e) => { setGap(Number(e.target.value)); setLandAt(null); }}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} sec</option>)}
          </select></label>
        <Button type="button" className="h-10 px-4" disabled={!ready.length || now == null} onClick={() => setLandAt(soonest(ready, now!, gather, gap, 60))}>
          {landAt == null ? "First rally in 1 minute" : "Start again"}
        </Button>
        {now != null && <span className="pb-2.5 font-mono text-[13px] text-muted-foreground tabular-nums">{clock(now)} UTC</span>}
      </div>
      {missing.length > 0 && (
        <p className="mt-3 text-[13px] text-warn">Add a march time for {missing.map((r) => r.leader).join(", ")}{ready.length ? " to include them" : " first"}.</p>
      )}
      {now != null && plan.length > 0 && (
        <ol className="mt-4 divide-y border-y" aria-live="off">
          {plan.map((l) => {
            const [what, ms] = now < l.openAt ? ["Open rally in", l.openAt - now] : now < l.marchAt ? ["Marches in", l.marchAt - now] : now < l.landAt ? ["Hits in", l.landAt - now] : ["Hit", null];
            const soon = now < l.openAt && l.openAt - now <= 10_000;
            return (
              <li key={l.team} className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{leader.get(l.team)}</span>
                  <span className="block font-mono text-xs text-muted-foreground tabular-nums">open {clock(l.openAt)} · hit {clock(l.landAt)}</span>
                </span>
                <span className="flex-none text-right">
                  <span className={cn("block text-xs", soon ? "text-warn" : "text-muted-foreground")}>{what}</span>
                  {ms != null && <span className={cn("block font-mono text-xl leading-tight font-semibold tabular-nums", soon && "text-warn")}>{left(ms)}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Uses this device&apos;s clock. To share it, call out the opening times in UTC: other officers&apos; screens don&apos;t follow this one.</p>
    </Section>
  );
}
