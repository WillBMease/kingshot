"use client";
// When members are on: share of the roster whose power changed in each hour of the day, averaged over
// the last week of hourly rosters and shown in the reader's own time zone.
import { useSyncExternalStore } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "./ui/chart";
import { Empty, Placeholder } from "./kit";
import type { PulsePoint } from "@/lib/stats";

const config = { share: { label: "Active", color: "var(--series)" } } satisfies ChartConfig;
const noop = () => () => {};

function hourLabel(h: number, long = false) {
  const suffix = h < 12 ? (long ? " AM" : "a") : (long ? " PM" : "p");
  return `${h % 12 || 12}${suffix}`;
}

export function ActiveHours({ pulse }: { pulse: PulsePoint[] }) {
  // Hours depend on the browser's time zone, so draw only after hydration.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  if (!ready) return <Placeholder className="h-56" />;

  const buckets = Array.from({ length: 24 }, () => ({ sum: 0, n: 0 }));
  for (const p of pulse) {
    const b = buckets[new Date(p.at).getHours()];
    b.sum += p.active / p.of;
    b.n++;
  }
  const covered = buckets.filter((b) => b.n).length;
  if (covered < 18)
    return <Empty>This chart fills in after about a day of hourly rosters ({covered} of 24 hours so far).</Empty>;

  const data = buckets.map((b, hour) => ({ hour, share: b.n ? (b.sum / b.n) * 100 : null, n: b.n }));
  // Busiest three-hour stretch, wrapping past midnight.
  let peak = 0, peakAvg = -1;
  for (let h = 0; h < 24; h++) {
    const w = [0, 1, 2].map((k) => data[(h + k) % 24].share).filter((v): v is number => v != null);
    const avg = w.length ? w.reduce((a, v) => a + v, 0) / w.length : -1;
    if (avg > peakAvg) { peak = h; peakAvg = avg; }
  }
  const last = pulse.at(-1);
  const days = new Set(pulse.map((p) => new Date(p.at).toDateString())).size;

  return (
    <>
      <p className="mb-3 text-sm">
        Busiest from <strong>{hourLabel(peak, true)}</strong> to <strong>{hourLabel((peak + 3) % 24, true)}</strong> your time
        {last && <span className="text-muted-foreground"> · last hour: {last.active} of {last.of} active</span>}
      </p>
      <ChartContainer config={config} className="aspect-auto h-48 w-full sm:h-56" role="img"
        aria-label={`Share of members active by hour of day: ${data.map((d) => `${hourLabel(d.hour)} ${d.share == null ? "no data" : `${d.share.toFixed(0)}%`}`).join(", ")}`}>
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} barCategoryGap={2} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="hour" tickLine={false} axisLine={false} tickMargin={6} interval={2} fontSize={11}
            tickFormatter={(h: number) => hourLabel(h)} />
          <YAxis hide domain={[0, "dataMax"]} />
          <ChartTooltip
            cursor={{ fill: "var(--muted)" }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!active || !p) return null;
              return (
                <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                  <div className="mb-1 font-medium">{hourLabel(p.hour, true)} – {hourLabel((p.hour + 1) % 24, true)}</div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Members active</span>
                    <span className="font-mono">{p.share == null ? "–" : `${p.share.toFixed(0)}%`}</span>
                  </div>
                  <div className="mt-1 text-muted-foreground">Average of {p.n} day{p.n === 1 ? "" : "s"}</div>
                </div>
              );
            }}
          />
          <Bar dataKey="share" fill="var(--color-share)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <p className="mt-2 text-xs text-muted-foreground">
        Share of members whose power changed in each hour, averaged over {days} day{days === 1 ? "" : "s"}. Power
        changes when someone trains, builds or researches, so it&apos;s a stand-in for being online, not an exact count.
      </p>
    </>
  );
}
