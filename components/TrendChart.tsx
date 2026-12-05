"use client";

import { useRef, useState } from "react";
import { fmt } from "@/lib/format";
import { Delta } from "./Delta";

export type TrendPoint = { date: string; value: number; note?: string };

/** Single-series line chart with a crosshair tooltip. */
export function TrendChart({ points, label, emptyText }: { points: TrendPoint[]; label: string; emptyText: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  if (points.length < 2) return <div className="empty">{emptyText}</div>;

  const W = 1000, H = 260, L = 78, R = 12, T = 12, B = 26;
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.15 || hi * 0.01 || 1;
  lo -= pad; hi += pad;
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
  // date labels at least ~90 units apart, always including the last one
  const labelIdx: number[] = [];
  for (let i = points.length - 1; i >= 0; i--)
    if (!labelIdx.length || x(labelIdx[labelIdx.length - 1]) - x(i) >= 90) labelIdx.push(i);
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = svgRef.current!.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    xs.forEach((px, i) => { if (Math.abs(px - sx) < Math.abs(xs[best] - sx)) best = i; });
    setHover(best);
  }

  const h = hover != null ? points[hover] : null;
  return (
    <div className="chart">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}
        onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <g className="axis">
          {ticks.map((v, i) => (
            <g key={i}>
              <line className="gridline" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
              <text x={L - 8} y={y(v) + 5} textAnchor="end">{fmt(v)}</text>
            </g>
          ))}
          {labelIdx.map((i) => (
            <text key={points[i].date} x={x(i)} y={H - 4} textAnchor={i === points.length - 1 ? "end" : i === 0 ? "start" : "middle"}>
              {points[i].date.slice(5)}
            </text>
          ))}
        </g>
        <path className="area" d={area} />
        <path className="line" d={solid} />
        {gaps && <path className="line gap" d={gaps}><title>No snapshot on the days in between</title></path>}
        {h && hover != null && <>
          <line className="cross" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />
          <circle className="dot" r={5} cx={x(hover)} cy={y(h.value)} />
        </>}
        <rect x={L} y={0} width={W - L - R} height={H} fill="transparent" />
      </svg>
      {h && hover != null && (
        <div className="tip" style={{
          left: `${(x(hover) / W) * 100}%`, top: `${(y(h.value) / H) * 100}%`,
          // keep the tooltip inside the chart near either edge
          transform: `translate(${x(hover) > W * 0.75 ? "-100%" : x(hover) < W * 0.25 ? "0%" : "-50%"}, -115%)`,
        }}>
          {h.date} · <b>{fmt(h.value)}</b>{" "}
          {hover > 0 && <Delta value={h.value - points[hover - 1].value} />}
          {h.note && <> · {h.note}</>}
        </div>
      )}
    </div>
  );
}
