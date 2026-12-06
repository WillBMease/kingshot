"use client";

import { useCallback, useState } from "react";
import { fmt } from "@/lib/format";
import { Empty } from "./kit";
import { Delta } from "./Delta";

export type TrendPoint = { date: string; value: number; note?: string };

/**
 * Single-series line chart with a crosshair tooltip.
 * The SVG is drawn at the container's real pixel width, so axis labels stay readable on a phone
 * instead of shrinking with a fixed viewBox. Tap (or hover) to see a day's value.
 */
export function TrendChart({ points, label, emptyText }: { points: TrendPoint[]; label: string; emptyText: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (points.length < 2) return <Empty>{emptyText}</Empty>;

  const narrow = width != null && width < 640;
  const W = width ?? 1000, H = narrow ? 200 : 260, R = 8, T = 10, B = 24;
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.15 || hi * 0.01 || 1;
  lo -= pad; hi += pad;
  const nTicks = narrow ? 4 : 5;
  const ticks = Array.from({ length: nTicks }, (_, i) => lo + ((hi - lo) * i) / (nTicks - 1));
  // room for the longest y-axis label (~7px per mono character at 11–12px)
  const L = 12 + Math.max(...ticks.map((v) => fmt(v).length)) * 7.2;
  // x is positioned by date, so missing days show as a wider (dashed) gap instead of being hidden
  const DAY = 86_400_000;
  const ms = points.map((p) => Date.parse(p.date + "T00:00:00Z"));
  const span = ms[ms.length - 1] - ms[0] || 1;
  const xs = ms.map((m) => L + ((m - ms[0]) / span) * (W - L - R));
  const x = (i: number) => xs[i];
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let solid = "", gaps = "";
  points.forEach((p, i) => {
    if (i === 0) { solid += `M${x(0)},${y(p.value)}`; return; }
    const seg = `${x(i)},${y(p.value)}`;
    if (ms[i] - ms[i - 1] > 1.5 * DAY) {
      gaps += `M${x(i - 1)},${y(points[i - 1].value)}L${seg}`;
      solid += `M${seg}`;
    } else solid += `L${seg}`;
  });
  const area = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join("") +
    `L${x(points.length - 1)},${H - B}L${x(0)},${H - B}Z`;
  // date labels at least ~56px apart, always including the last one
  const labelIdx: number[] = [];
  for (let i = points.length - 1; i >= 0; i--)
    if (!labelIdx.length || x(labelIdx[labelIdx.length - 1]) - x(i) >= 56) labelIdx.push(i);

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    xs.forEach((px, i) => { if (Math.abs(px - sx) < Math.abs(xs[best] - sx)) best = i; });
    setHover(best);
  }

  const h = hover != null ? points[hover] : null;
  return (
    <div ref={measure} className="relative" style={{ height: width == null ? undefined : H }}>
      {width == null ? (
        // first paint, before the width is known: reserve the chart's height
        <div className="h-[200px] sm:h-[260px]" />
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label}
          className="block touch-pan-y overflow-visible"
          onPointerDown={onMove} onPointerMove={onMove}
          // on touch screens keep the last tapped day showing; mice clear it on leave
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}>
          <g className="fill-muted-foreground font-mono text-[11px] sm:text-xs">
            {ticks.map((v, i) => (
              <g key={i}>
                <line className="stroke-grid" strokeWidth={1} x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
                <text x={L - 8} y={y(v) + 4} textAnchor="end">{fmt(v)}</text>
              </g>
            ))}
            {labelIdx.map((i) => (
              <text key={points[i].date} x={x(i)} y={H - 4} textAnchor={i === points.length - 1 ? "end" : i === 0 ? "start" : "middle"}>
                {points[i].date.slice(5)}
              </text>
            ))}
          </g>
          <path className="fill-series opacity-[.08]" d={area} />
          <path className="fill-none stroke-series" strokeWidth={2} strokeLinejoin="round" d={solid} />
          {gaps && (
            <path className="fill-none stroke-series opacity-60" strokeWidth={2} strokeDasharray="5 5" d={gaps}>
              <title>No snapshot on the days in between</title>
            </path>
          )}
          {h && hover != null && <>
            <line className="stroke-muted-foreground" strokeWidth={1} strokeDasharray="3 3" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />
            <circle className="fill-series stroke-card" strokeWidth={2} r={5} cx={x(hover)} cy={y(h.value)} />
          </>}
          <rect x={L} y={0} width={W - L - R} height={H} fill="transparent" />
        </svg>
      )}
      {width != null && h && hover != null && (
        <div className="pointer-events-none absolute z-20 rounded-lg border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap text-popover-foreground shadow-lg" style={{
          left: x(hover), top: y(h.value),
          // keep the tooltip inside the chart near either edge
          transform: `translate(${x(hover) > W * 0.75 ? "-100%" : x(hover) < W * 0.25 ? "0%" : "-50%"}, -115%)`,
        }}>
          {h.date} · <b className="font-mono">{fmt(h.value)}</b>{" "}
          {hover > 0 && <Delta value={h.value - points[hover - 1].value} />}
          {h.note && <> · {h.note}</>}
        </div>
      )}
    </div>
  );
}
