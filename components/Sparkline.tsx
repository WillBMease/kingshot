import { useId } from "react";
import { fmt } from "@/lib/format";

export type PctDomain = [lo: number, hi: number];

/**
 * A member's power trend as % change from their first tracked value.
 * Every row shares `domain`, so slopes compare across members: a flat line means no growth and a
 * steeper line means faster growth. Values outside the domain are clipped at the edge.
 * Gaps (days not in the alliance) break the line.
 */
export function Sparkline({ points, domain, width = 96, height = 26 }: {
  points: [string, number | null][]; domain: PctDomain; width?: number; height?: number;
}) {
  const clipId = useId();
  const known = points.filter((p): p is [string, number] => p[1] != null);
  if (known.length < 2 || !known[0][1]) return null;

  const base = known[0][1];
  const [lo, hi] = domain;
  const pad = 3;
  const x = (i: number) => pad + (i / (points.length - 1)) * (width - pad * 2);
  const y = (pct: number) => height - pad - ((pct - lo) / (hi - lo || 1)) * (height - pad * 2);

  let d = "", started = false;
  const dots: [number, number][] = [];
  points.forEach(([, n], i) => {
    if (n == null) { started = false; return; }
    const px = x(i), py = y(((n - base) / base) * 100);
    d += `${started ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`;
    started = true;
    dots.push([px, py]);
  });
  const last = dots[dots.length - 1];
  const showDots = known.length <= 12; // with few snapshots, make each one visible

  const v0 = known[0], v1 = known[known.length - 1];
  const pct = ((v1[1] - v0[1]) / v0[1]) * 100;
  const title = `${v0[0]} → ${v1[0]}: ${fmt(v0[1])} → ${fmt(v1[1])} (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)`;

  return (
    <svg className="block" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
      <title>{title}</title>
      <clipPath id={clipId}><rect x={0} y={0} width={width} height={height} /></clipPath>
      {lo < 0 && hi > 0 && <line className="stroke-border [stroke-dasharray:2_2]" x1={pad} x2={width - pad} y1={y(0)} y2={y(0)} />}
      <g clipPath={`url(#${clipId})`}>
        <path d={d} className="fill-none stroke-series stroke-[1.5]" />
        {showDots ? dots.map(([cx, cy], i) => <circle key={i} className="fill-series" cx={cx} cy={cy} r={i === dots.length - 1 ? 2.5 : 1.75} />)
          : <circle className="fill-series" cx={last[0]} cy={last[1]} r={2.5} />}
      </g>
    </svg>
  );
}

/**
 * Shared % scale for a set of sparklines: covers the 95th-percentile swing so a single outlier
 * (e.g. a new member's first big jump) doesn't squash everyone else's line. Always includes 0.
 */
export function sharedDomain(series: [string, number | null][][]): PctDomain {
  const ups: number[] = [], downs: number[] = [];
  for (const s of series) {
    const known = s.map((p) => p[1]).filter((n): n is number => n != null);
    if (known.length < 2 || !known[0]) continue;
    const pcts = known.map((n) => ((n - known[0]) / known[0]) * 100);
    ups.push(Math.max(...pcts));
    downs.push(Math.min(...pcts));
  }
  const pick = (xs: number[], q: number) => {
    if (!xs.length) return 0;
    const sorted = [...xs].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
  };
  const hi = Math.max(pick(ups, 0.95), 0.5); // at least ±0.5% so tiny changes don't look huge
  const lo = Math.min(pick(downs, 0.05), -Math.min(hi * 0.25, 0.5));
  return [lo, hi];
}
