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

type Mode = "hourly" | "daily" | "7" | "30";

/**
 * Single-series area chart (Recharts) with a crosshair tooltip: value, change from the previous point,
 * note. With `hourly` points, a toggle switches between the daily series and the last 48 hours; with
 * `ranges`, the daily series can also be cut to the last 7 or 30 days (offered once there's more than that).
 */
export function TrendChart({ points, hourly, label, emptyText, ranges, valueLabel = "Power", whole }: {
  points: TrendPoint[]; hourly?: TrendPoint[]; label: string; emptyText: string; ranges?: boolean; valueLabel?: string;
  whole?: boolean; // whole-number values (headcounts): no fractional axis ticks
}) {
  const canHourly = (hourly?.length ?? 0) >= 3;
  const spanDays = points.length >= 2 ? (Date.parse(points.at(-1)!.date) - Date.parse(points[0].date)) / 86_400_000 : 0;
  const options: [Mode, string][] = [
    ...(canHourly ? [["hourly", "48h"] as [Mode, string]] : []),
    ...(ranges && spanDays > 7 ? [["7", "7d"] as [Mode, string]] : []),
    ...(ranges && spanDays > 30 ? [["30", "30d"] as [Mode, string]] : []),
    ["daily", ranges ? "All" : "Daily"],
  ];
  // Start on the 48h view while there's only one day of daily points to draw.
  const [mode, setMode] = useState<Mode>(points.length < 2 && canHourly ? "hourly" : "daily");
  const toggle = options.length > 1 && (
    <ToggleGroup type="single" variant="outline" size="sm" value={mode} aria-label="Time range"
      onValueChange={(v) => { if (v) setMode(v as Mode); }} className="mb-2 ml-auto">
      {options.map(([v, text]) => (
        <ToggleGroupItem key={v} value={v} className="px-2.5 text-xs data-[state=on]:border-info data-[state=on]:bg-info-soft data-[state=on]:text-info">{text}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
  const isHourly = mode === "hourly" && canHourly;
  const cut = mode === "7" || mode === "30" ? Date.parse(points.at(-1)!.date) - +mode * 86_400_000 : null;
  const shown = isHourly ? hourly! : cut != null ? points.filter((p) => Date.parse(p.date) >= cut) : points;
  if (shown.length < 2) return <>{toggle}<Empty>{emptyText}</Empty></>;
  return (
    <div className="flex flex-col">
      {toggle}
      <Chart points={shown} label={isHourly ? `${label} (last 48 hours)` : label} hourlyAxis={isHourly} valueLabel={valueLabel} whole={whole} />
    </div>
  );
}

function Chart({ points, label, hourlyAxis, valueLabel, whole }: { points: TrendPoint[]; label: string; hourlyAxis: boolean; valueLabel: string; whole?: boolean }) {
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
        <YAxis domain={yDomain} allowDecimals={!whole} tickLine={false} axisLine={false} width={52} tickCount={5} tickFormatter={(v: number) => fmt(v)} />
        <ChartTooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
          content={({ active, payload }) => {
            const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
            if (!active || !p) return null;
            return <ChartTip title={hourlyAxis ? hourTitle(p.date) : p.date} rows={[{ label: valueLabel, value: p.value, change: p.prev != null ? p.value - p.prev : null }]} foot={p.note} />;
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
