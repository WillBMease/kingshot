"use client";
// The typical path of a kingdom by age (median line, middle-half band) with one or two kingdoms on it.
import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { fmt } from "@/lib/format";
import { METRICS, type Metric } from "@/lib/kingdomNorm";
import type { AgeCurve } from "@/lib/kingdomAge";
import { ChartContainer, ChartTooltip, type ChartConfig } from "./ui/chart";
import { ChartTip } from "./charts";
import { Empty } from "./kit";
import { cn } from "@/lib/utils";

export function AgeChart({ curves, names }: { curves: AgeCurve[]; names: Record<number, string> }) {
  const options = curves.filter((c) => c.curve.length > 1);
  const [metric, setMetric] = useState<Metric>("top_players");
  const c = options.find((o) => o.metric === metric) ?? options[0];
  if (!c) return <Empty>The typical path appears once enough kingdoms have been read.</Empty>;
  const def = METRICS.find((m) => m.key === c.metric)!;
  const lines = c.lines.filter((l) => l.points.length);
  // One row per age: the curve every few days, the kingdoms' own readings in between.
  const rows = new Map<number, Record<string, number | [number, number]>>();
  const at = (age: number) => { const k = Math.round(age * 10) / 10; if (!rows.has(k)) rows.set(k, { age: k }); return rows.get(k)!; };
  for (const p of c.curve) Object.assign(at(p.age), { mid: p.mid, band: [p.low, p.high] });
  for (const l of lines) for (const [age, v] of l.points) at(age)[`k${l.kid}`] = v;
  const data = [...rows.values()].sort((a, b) => (a.age as number) - (b.age as number));
  const color = (i: number) => `var(--cat-${i + 1})`;
  const config = { mid: { label: "Typical", color: "var(--muted-foreground)" }, ...Object.fromEntries(lines.map((l, i) => [`k${l.kid}`, { label: names[l.kid], color: color(i) }])) } satisfies ChartConfig;
  const near = (age: number) => c.curve.reduce((a, b) => (Math.abs(b.age - age) < Math.abs(a.age - age) ? b : a));
  return (
    <>
      <div role="group" aria-label="Measure" className="mb-3 flex gap-1 overflow-x-auto [scrollbar-width:none] lg:flex-wrap [&::-webkit-scrollbar]:hidden">
        {METRICS.filter((m) => options.some((o) => o.metric === m.key)).map((m) => (
          <button key={m.key} type="button" aria-pressed={m.key === c.metric} onClick={() => setMetric(m.key)} title={m.note}
            className={cn("flex-none cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground hover:text-foreground",
              m.key === c.metric && "border-info bg-info-soft text-info hover:text-info")}>
            {m.label}
          </button>
        ))}
      </div>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
        {lines.map((l, i) => <li key={l.kid} className={cn("flex items-center gap-1.5", i === 0 && "font-semibold")}><i aria-hidden className="h-0.5 w-4 rounded" style={{ background: color(i) }} />{names[l.kid]}</li>)}
        <li className="flex items-center gap-1.5"><i aria-hidden className="w-4 border-t-2 border-dashed border-muted-foreground" />Typical kingdom</li>
        <li className="flex items-center gap-1.5"><i aria-hidden className="h-2.5 w-4 rounded-sm bg-muted-foreground/25" />Middle half</li>
      </ul>
      <ChartContainer config={config} className="aspect-auto h-60 w-full sm:h-80" role="img" aria-label={`${def.label} by kingdom age: typical range and ${lines.map((l) => names[l.kid]).join(", ")}`}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="age" type="number" domain={["dataMin", "dataMax"]} tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} tickFormatter={(v: number) => `day ${Math.round(v)}`} />
          <YAxis domain={["auto", "auto"]} tickLine={false} axisLine={false} width={52} tickCount={5} tickFormatter={(v: number) => fmt(v)} />
          <ChartTooltip cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as Record<string, number> | undefined;
              if (!active || !p) return null;
              const n = near(p.age);
              return <ChartTip title={`Day ${Math.round(p.age)}`} rows={[
                ...lines.flatMap((l, i) => (p[`k${l.kid}`] != null ? [{ label: names[l.kid], value: p[`k${l.kid}`], color: color(i), strong: i === 0 }] : [])),
                { label: "Typical", value: n.mid }, { label: "Middle half, from", value: n.low }, { label: "to", value: n.high },
              ]} />;
            }} />
          <Area dataKey="band" stroke="none" fill="var(--muted-foreground)" fillOpacity={0.16} connectNulls isAnimationActive={false} activeDot={false} />
          <Line dataKey="mid" stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={false} connectNulls isAnimationActive={false} />
          {lines.map((l, i) => (
            <Line key={l.kid} dataKey={`k${l.kid}`} stroke={color(i)} strokeWidth={2.5} connectNulls isAnimationActive={false}
              dot={l.points.length < 3 ? { r: 4, strokeWidth: 0, fill: color(i) } : false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }} />
          ))}
        </ComposedChart>
      </ChartContainer>
      <p className="mt-2 text-xs text-muted-foreground">{def.note}. The typical line is today&apos;s kingdoms at each age, not one kingdom followed over time.</p>
    </>
  );
}
