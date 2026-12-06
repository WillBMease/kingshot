"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { fmt } from "@/lib/format";
import { ChartContainer, ChartTooltip, type ChartConfig } from "./ui/chart";
import { ChartTip, shortDate, yDomain } from "./charts";
import { Empty } from "./kit";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

export type TrendPoint = { date: string; value: number; note?: string }; // date: day key, or an ISO time for hourly points

const config = { value: { label: "Power", color: "var(--series)" } } satisfies ChartConfig;

const hourTick = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric" });
const hourTitle = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Single-series area chart (Recharts) with a crosshair tooltip: value, change from the previous point,
 * note. With `hourly` points, a toggle switches between the daily series and the last 48 hours.
 */
export function TrendChart({ points, hourly, label, emptyText }: { points: TrendPoint[]; hourly?: TrendPoint[]; label: string; emptyText: string }) {
  const canHourly = (hourly?.length ?? 0) >= 3;
  // Start on the 48h view while there's only one day of daily points to draw.
  const [mode, setMode] = useState<"daily" | "hourly">(points.length < 2 && canHourly ? "hourly" : "daily");
  const toggle = canHourly && (
    <ToggleGroup type="single" variant="outline" size="sm" value={mode} aria-label="Time range"
      onValueChange={(v) => { if (v) setMode(v as "daily" | "hourly"); }} className="mb-2 ml-auto">
      <ToggleGroupItem value="daily" className="px-2.5 text-xs data-[state=on]:border-info data-[state=on]:bg-info-soft data-[state=on]:text-info">Daily</ToggleGroupItem>
      <ToggleGroupItem value="hourly" className="px-2.5 text-xs data-[state=on]:border-info data-[state=on]:bg-info-soft data-[state=on]:text-info">48h</ToggleGroupItem>
    </ToggleGroup>
  );
  const shown = mode === "hourly" && canHourly ? hourly! : points;
  const isHourly = shown === hourly;
  if (shown.length < 2) return <>{toggle}<Empty>{emptyText}</Empty></>;
  return (
    <div className="flex flex-col">
      {toggle}
      <Chart points={shown} label={isHourly ? `${label} (last 48 hours)` : label} hourlyAxis={isHourly} />
    </div>
  );
}

function Chart({ points, label, hourlyAxis }: { points: TrendPoint[]; label: string; hourlyAxis: boolean }) {
  const data = points.map((p, i) => ({ ...p, prev: i ? points[i - 1].value : null }));
  const dots = points.length <= 20;
  return (
    <ChartContainer config={config} className="aspect-auto h-52 w-full sm:h-64" role="img" aria-label={label}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
        <defs>
          <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={hourlyAxis ? hourTick : shortDate} />
        <YAxis domain={yDomain} tickLine={false} axisLine={false} width={52} tickCount={5} tickFormatter={(v: number) => fmt(v)} />
        <ChartTooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
          content={({ active, payload }) => {
            const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
            if (!active || !p) return null;
            return <ChartTip title={hourlyAxis ? hourTitle(p.date) : p.date} rows={[{ label: "Power", value: p.value, change: p.prev != null ? p.value - p.prev : null }]} foot={p.note} />;
          }}
        />
        <Area
          dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} fill="url(#trend-fill)"
          dot={dots ? { r: 3, strokeWidth: 0, fill: "var(--color-value)" } : false}
          activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}
