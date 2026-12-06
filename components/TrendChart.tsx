"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { fmt } from "@/lib/format";
import { ChartContainer, ChartTooltip, type ChartConfig } from "./ui/chart";
import { ChartTip, shortDate, yDomain } from "./charts";
import { Empty } from "./kit";

export type TrendPoint = { date: string; value: number; note?: string };

const config = { value: { label: "Power", color: "var(--series)" } } satisfies ChartConfig;

/** Single-series area chart (Recharts) with a crosshair tooltip: value, change from the previous point, note. */
export function TrendChart({ points, label, emptyText }: { points: TrendPoint[]; label: string; emptyText: string }) {
  if (points.length < 2) return <Empty>{emptyText}</Empty>;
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
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={shortDate} />
        <YAxis domain={yDomain} tickLine={false} axisLine={false} width={52} tickCount={5} tickFormatter={(v: number) => fmt(v)} />
        <ChartTooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
          content={({ active, payload }) => {
            const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
            if (!active || !p) return null;
            return <ChartTip title={p.date} rows={[{ label: "Power", value: p.value, change: p.prev != null ? p.value - p.prev : null }]} foot={p.note} />;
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
