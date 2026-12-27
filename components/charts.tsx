"use client";
// Recharts charts built on components/ui/chart (shadcn). Colours come from theme tokens: `--series` for
// single-series charts, `--cat-1…5` (fixed order, colour-blind checked) for multi-series ones.
// See docs/design-system.md ("Charts").
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChartContainer, ChartTooltip, type ChartConfig } from "./ui/chart";
import { Delta } from "./Delta";
import { Empty } from "./kit";

/** "2026-12-05" → "Dec 5" (dates are tracking-day keys, not instants, so no time zone shift). */
export function shortDate(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  if (!y || !m || !day) return d;
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** Y-axis domain padded around the data so small changes are visible, without starting at zero. */
export function yDomain([lo, hi]: readonly [number, number]): [number, number] {
  const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.01 || 1;
  return [Math.max(0, lo - pad), hi + pad];
}

/** Tooltip body shared by the charts: a title, one row per series (swatch, label, value, change), a footnote. */
export function ChartTip({ title, rows, foot }: {
  title: string;
  rows: { label: string; value: number | null; change?: number | null; color?: string; strong?: boolean }[];
  foot?: string;
}) {
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="mb-1 font-medium">{/^\d{4}-\d{2}-\d{2}$/.test(title) ? shortDate(title) : title}</div>
      <div className="grid gap-1">
        {rows.map((r) => (
          <div key={r.label} className={cn("flex items-center gap-2", r.strong && "font-semibold")}>
            {r.color && <i aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: r.color }} />}
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{r.label}</span>
            <span className="font-mono">{r.value == null ? "–" : fmt(r.value)}</span>
            {r.change !== undefined && <span className="font-mono"><Delta value={r.change} /></span>}
          </div>
        ))}
      </div>
      {foot && <div className="mt-1 text-muted-foreground">{foot}</div>}
    </div>
  );
}

// ---- 7-day growth distribution -------------------------------------------------------------

const BINS: { label: string; test: (p: number) => boolean }[] = [
  { label: "Down", test: (p) => p < 0 },
  { label: "0%", test: (p) => p === 0 },
  { label: "0–1%", test: (p) => p > 0 && p < 1 },
  { label: "1–2%", test: (p) => p >= 1 && p < 2 },
  { label: "2–3%", test: (p) => p >= 2 && p < 3 },
  { label: "3–5%", test: (p) => p >= 3 && p < 5 },
  { label: "5–10%", test: (p) => p >= 5 && p < 10 },
  { label: "10%+", test: (p) => p >= 10 },
];
const growthConfig = { count: { label: "Members", color: "var(--series)" } } satisfies ChartConfig;

/**
 * How many members grew by how much over 7 days (% of their power). Answers "is growth broad or
 * carried by a few?". Declines and flat members keep the same bar colour: the axis labels say which.
 */
export function GrowthDistribution({ pct7, since }: { pct7: (number | null)[]; since: string | null }) {
  const known = pct7.filter((p): p is number => p != null);
  if (known.length < 2) return <Empty>The growth spread appears after the second daily snapshot.</Empty>;
  const data = BINS.map((b) => ({ bin: b.label, count: known.filter(b.test).length }));
  const median = [...known].sort((a, b) => a - b)[Math.floor(known.length / 2)];
  return (
    <>
      <ChartContainer config={growthConfig} className="aspect-auto h-48 w-full sm:h-56" role="img"
        aria-label={`Members by 7-day power growth: ${data.map((d) => `${d.bin} ${d.count}`).join(", ")}`}>
        <BarChart data={data} margin={{ top: 16, right: 4, bottom: 0, left: 4 }} barCategoryGap={2} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="bin" tickLine={false} axisLine={false} tickMargin={6} interval={0} fontSize={11} />
          <YAxis hide allowDecimals={false} />
          <ChartTooltip
            cursor={{ fill: "var(--muted)" }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!active || !p) return null;
              return <ChartTip title={`7-day growth ${p.bin}`} rows={[{ label: "Members", value: p.count }]} />;
            }}
          />
          <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} isAnimationActive={false}
            label={{ position: "top", fontSize: 11, fill: "var(--muted-foreground)", formatter: (v: unknown) => (v ? String(v) : "") }} />
        </BarChart>
      </ChartContainer>
      <p className="mt-2 text-xs text-muted-foreground">
        Median member: {median >= 0 ? "+" : ""}{median.toFixed(1)}%{since ? ` since ${shortDate(since)}` : ""}.
      </p>
    </>
  );
}

// ---- kingdom power race --------------------------------------------------------------------

export type RaceSeries = { key: string; label: string; home?: boolean; points: [string, number | null][] };

/**
 * Power over time for up to five alliances (ours first, in brand brass). Lines get a legend and a
 * label at their right end so identity never depends on colour alone.
 */
export function PowerRace({ series, empty = "The race chart appears after the second daily snapshot.", what = "Alliance power" }: {
  series: RaceSeries[]; empty?: string; what?: string;
}) {
  const shown = series.slice(0, 5);
  const dates = shown[0]?.points.map((p) => p[0]) ?? [];
  if (dates.length < 2) return <Empty>{empty}</Empty>;
  const config = Object.fromEntries(shown.map((s, i) => [s.key, { label: s.label, color: `var(--cat-${i + 1})` }])) satisfies ChartConfig;
  const data = dates.map((date, i) => ({ date, ...Object.fromEntries(shown.map((s) => [s.key, s.points[i]?.[1] ?? null])) }));
  const all = shown.flatMap((s) => s.points.map((p) => p[1]).filter((v): v is number => v != null));
  const dots = dates.length <= 20;
  return (
    <>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
        {shown.map((s, i) => (
          <li key={s.key} className={cn("flex items-center gap-1.5", s.home && "font-semibold")}>
            <i aria-hidden className="h-0.5 w-4 rounded" style={{ background: `var(--cat-${i + 1})` }} />{s.label}
          </li>
        ))}
      </ul>
      <ChartContainer config={config} className="aspect-auto h-60 w-full sm:h-72" role="img"
        aria-label={`${what} over time: ${shown.map((s) => s.label).join(", ")}`}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={shortDate} />
          <YAxis domain={yDomain([Math.min(...all), Math.max(...all)])} tickLine={false} axisLine={false} width={52} tickCount={5}
            tickFormatter={(v: number) => fmt(v)} />
          <ChartTooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const i = dates.indexOf(String(label));
              const rows = shown
                .map((s, n) => ({
                  label: s.label, color: `var(--cat-${n + 1})`, strong: s.home,
                  value: s.points[i]?.[1] ?? null,
                  change: i > 0 && s.points[i]?.[1] != null && s.points[i - 1]?.[1] != null ? s.points[i][1]! - s.points[i - 1][1]! : null,
                }))
                .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
              return <ChartTip title={String(label)} rows={rows} />;
            }}
          />
          {shown.map((s) => (
            <Line key={s.key} dataKey={s.key} type="monotone" stroke={`var(--color-${s.key})`} strokeWidth={s.home ? 2.5 : 2}
              dot={dots ? { r: 3, strokeWidth: 0, fill: `var(--color-${s.key})` } : false}
              activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }} connectNulls={false} isAnimationActive={false} />
          ))}
        </LineChart>
      </ChartContainer>
    </>
  );
}

// ---- KvK preparation score -----------------------------------------------------------------

export type ScorePoint = { at: number; label: string; us: number; them: number };

/** Both kingdoms' points so far, reading by reading. Ours is always the first colour. */
export function ScoreRace({ points, days, us, them }: { points: ScorePoint[]; days: { at: number; label: string }[]; us: string; them: string }) {
  const config = { us: { label: us, color: "var(--cat-1)" }, them: { label: them, color: "var(--cat-2)" } } satisfies ChartConfig;
  const last = points.at(-1)!;
  return (
    <>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
        {(["us", "them"] as const).map((k) => <li key={k} className={cn("flex items-center gap-1.5", k === "us" && "font-semibold")}><i aria-hidden className="h-0.5 w-4 rounded" style={{ background: config[k].color }} />{config[k].label}</li>)}
      </ul>
      <ChartContainer config={config} className="aspect-auto h-56 w-full sm:h-64" role="img" aria-label={`Preparation points so far: ${us} ${fmt(last.us)}, ${them} ${fmt(last.them)}`}>
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="at" type="number" domain={["dataMin", "dataMax"]} ticks={days.map((d) => d.at)} tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(v: number) => days.find((d) => d.at === v)?.label ?? ""} />
          <YAxis domain={[0, "auto"]} tickLine={false} axisLine={false} width={52} tickCount={5} tickFormatter={(v: number) => (v ? fmt(v) : "0")} />
          <ChartTooltip cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as ScorePoint | undefined;
              if (!active || !p) return null;
              return <ChartTip title={p.label} rows={[{ label: us, value: p.us, color: config.us.color, strong: true }, { label: them, value: p.them, color: config.them.color }]} foot={p.us === p.them ? "Level" : `${p.us > p.them ? "We're ahead" : "They're ahead"} by ${fmt(Math.abs(p.us - p.them))}`} />;
            }} />
          {(["them", "us"] as const).map((k) => <Line key={k} dataKey={k} type="linear" stroke={`var(--color-${k})`} strokeWidth={k === "us" ? 2.5 : 2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }} isAnimationActive={false} />)}
        </LineChart>
      </ChartContainer>
    </>
  );
}
