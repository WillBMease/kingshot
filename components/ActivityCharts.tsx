"use client";
// Activity over time: a weekday × hour heatmap of the hourly pulse (reader's time zone), and how many
// members' power changed on each tracked day.
import { useState, useSyncExternalStore } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { PulsePoint } from "@/lib/stats";
import type { DailyActive } from "@/lib/history";
import { ChartContainer, ChartTooltip, type ChartConfig } from "./ui/chart";
import { shortDate } from "./charts";
import { Empty, Placeholder } from "./kit";

const noop = () => () => {};
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
const hourLong = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** Share of members active for each weekday and hour, averaged over the hourly rosters we still hold. */
export function WeekHeatmap({ pulse }: { pulse: PulsePoint[] }) {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  if (!ready) return <Placeholder className="h-56" />;

  const cells = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ sum: 0, n: 0 })));
  for (const p of pulse) {
    const at = new Date(p.at);
    const c = cells[(at.getDay() + 6) % 7][at.getHours()];
    c.sum += p.active / p.of;
    c.n++;
  }
  const filled = cells.flat().filter((c) => c.n).length;
  if (filled < 48) return <Empty>Fills in after a few days of hourly rosters ({filled} of 168 weekday-hours so far).</Empty>;
  const max = Math.max(...cells.flat().map((c) => (c.n ? c.sum / c.n : 0)), 0.01);
  const share = (c: { sum: number; n: number }) => (c.n ? c.sum / c.n : null);
  const h = hover && cells[hover.d][hover.h];

  return (
    <>
      <p className="mb-3 h-5 text-sm" aria-live="polite">
        {hover && h
          ? <>{DAYS[hover.d]} {hourLong(hover.h)}: {share(h) == null ? <span className="text-muted-foreground">no rosters yet</span>
            : <><strong>{(share(h)! * 100).toFixed(0)}%</strong> of members active <span className="text-muted-foreground">({h.n} roster{h.n === 1 ? "" : "s"})</span></>}</>
          : <span className="text-muted-foreground">Darker is busier. Point at a cell for its numbers.</span>}
      </p>
      <div className="overflow-x-auto">
        <div className="grid min-w-[560px] gap-[2px]" style={{ gridTemplateColumns: "2.5rem repeat(24, minmax(0, 1fr))" }}
          role="img" aria-label="Share of members active by weekday and hour" onMouseLeave={() => setHover(null)}>
          <span />
          {Array.from({ length: 24 }, (_, hr) => (
            <span key={hr} className="text-center text-[10px] text-muted-foreground">{hr % 3 === 0 ? hourLabel(hr) : ""}</span>
          ))}
          {cells.map((row, d) => (
            <div key={d} className="contents">
              <span className="self-center text-[11px] text-muted-foreground">{DAYS[d]}</span>
              {row.map((c, hr) => {
                const v = share(c);
                return (
                  <span key={hr} onMouseEnter={() => setHover({ d, h: hr })}
                    className="h-6 rounded-[3px] outline-offset-1 hover:outline hover:outline-foreground"
                    style={{ background: v == null ? "var(--muted)" : `color-mix(in oklab, var(--series) ${Math.round(12 + (v / max) * 88)}%, transparent)`,
                      opacity: v == null ? 0.35 : 1 }} />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Your time zone. Hourly rosters are kept for two weeks, so each cell averages up to two days.
      </p>
    </>
  );
}

const dailyConfig = { share: { label: "Active", color: "var(--series)" } } satisfies ChartConfig;

/** Share of members whose power changed since the day before, for every tracked day. */
export function DailyActiveChart({ daily }: { daily: DailyActive[] }) {
  if (daily.length < 2) return <Empty>Appears after a few days of tracking.</Empty>;
  const data = daily.map((d) => ({ ...d, share: (d.changed / d.of) * 100 }));
  return (
    <ChartContainer config={dailyConfig} className="aspect-auto h-48 w-full sm:h-56" role="img"
      aria-label={`Share of members whose power changed each day: ${data.map((d) => `${d.date} ${d.share.toFixed(0)}%`).join(", ")}`}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} barCategoryGap={2} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={6} minTickGap={24} fontSize={11} tickFormatter={shortDate} />
        <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={36} ticks={[0, 50, 100]} tickFormatter={(v: number) => `${v}%`} fontSize={11} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={({ active, payload }) => {
            const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
            if (!active || !p) return null;
            return (
              <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                <div className="mb-1 font-medium">{shortDate(p.date)}</div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Power changed</span>
                  <span className="font-mono">{p.changed} of {p.of}</span>
                </div>
                <div className="mt-1 text-muted-foreground">{p.share.toFixed(0)}% of members</div>
              </div>
            );
          }}
        />
        <Bar dataKey="share" fill="var(--color-share)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}
