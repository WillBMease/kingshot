"use client";

// Interactive kingdom map: every top-100 player's city, alliance territories, the outposts and the
// kingdom's zones, on the 1200×1200 grid. Drawn as the game shows it, a diamond turned 45°, optionally tilted.
// Drag to pan, scroll or use the buttons to zoom, hover for details, click to select.
import { createElement, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen, Castle, Flame, Hammer, Locate, Minus, Plus, Search, Shield, ShieldHalf, Swords, Target, Tent, Trees, Wheat, X,
  type LucideIcon,
} from "lucide-react";
import type { KingdomMap as MapData, MapAlliance, MapCity, MapOutpost } from "@/lib/map";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";

const S = 1200; // the kingdom grid is 1200 × 1200 (MAP_SIZE in lib/map.ts)
const C = S / 2;
const TRACKED = ["var(--color-brand)", "#a78bfa"]; // brass, violet (kept apart from the light-blue shield ring)
const PICKED = "#2dd4bf"; // a selected other alliance
const OTHER = "#8b8b94";
const SHIELD = "#7dd3fc";
const BURN = "#fb923c";
const OPEN = "#f87171";
const MIN_ZOOM = 1, MAX_ZOOM = 32;
const TILT = 0.6; // vertical squash of the tilted view

/** Game coordinates → map-space point. The grid is turned 45° counter-clockwise into a diamond, as the
 *  game shows it (x runs up-right, y up-left); the tilted view also squashes it vertically. */
const projT = (x: number, y: number, t: boolean): Pt => {
  const dx = x - C, dd = C - y;
  return [C + (dx + dd) / 2, C + ((dd - dx) / 2) * (t ? TILT : 1)];
};
/** Map-space point → game coordinates (the inverse of projT). */
const unprojT = (sx: number, sy: number, t: boolean): Pt => {
  const a = sx - C, b = (sy - C) / (t ? TILT : 1);
  return [C + a - b, C - (a + b)];
};

// Zones as half-widths from the center, read off the outposts: level 3–4 outposts sit 210–330 tiles
// out, level 1–2 at 330–540. Inferred from positions, not from the game's own map.
const ZONES = [
  { h: 600, tint: 0 }, { h: 540, tint: 4 }, { h: 330, tint: 8 }, { h: 205, tint: 13 }, { h: 60, tint: 22 },
];

const OUTPOST_ICON: [RegExp, LucideIcon][] = [
  [/armory/i, ShieldHalf], [/arsenal/i, Swords], [/lodge/i, Tent], [/scholar/i, BookOpen], [/builder/i, Hammer],
  [/drill/i, Target], [/forager|grove/i, Trees], [/harvest|altar/i, Wheat],
];
const outpostIcon = (name: string) => OUTPOST_ICON.find(([re]) => re.test(name))?.[1] ?? Castle;
/** An outpost's icon (one of the fixed lucide icons above, picked by its building type). */
const OutpostGlyph = ({ name, ...props }: { name: string } & React.ComponentProps<LucideIcon>) => createElement(outpostIcon(name), props);

type Sel = { kind: "city"; c: MapCity } | { kind: "outpost"; o: MapOutpost } | { kind: "alliance"; a: MapAlliance };
type View = { k: number; x: number; y: number }; // zoom, and the top-left corner in screen-map units
type Pt = [number, number];

const fmtPower = (n: number | null | undefined) => (n == null ? "–" : n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n.toLocaleString());
const left = (iso: string | null | undefined, now: number) => {
  if (!iso) return null;
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return null;
  const h = ms / 3_600_000;
  return h < 1 ? `${Math.max(1, Math.round(ms / 60_000))}m` : h < 48 ? `${Math.floor(h)}h ${Math.round((h % 1) * 60)}m` : `${Math.floor(h / 24)}d`;
};
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** now: the server's clock at render, so shield and burn counts match between server and browser. */
export function KingdomMap({ data, tags, focus, now, ownerSince = {}, historySince = null }: {
  data: MapData; tags: string[]; focus: number | null; now: number;
  ownerSince?: Record<number, string>; historySince?: string | null; // outpost captures (lib/outpostHistory.ts)
}) {
  const [tilted, setTilted] = useState(false);
  const [layers, setLayers] = useState({ others: true, outposts: true, territory: true, zones: true });
  const [hiddenTags, setHiddenTags] = useState<string[]>([]);
  const [shieldOnly, setShieldOnly] = useState(false);
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const [sel, setSel] = useState<Sel | null>(null);
  const [hover, setHover] = useState<{ sel: Sel; px: number; py: number } | null>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 800));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const proj = useCallback((x: number, y: number): Pt => projT(x, y, tilted), [tilted]);

  const allianceOf = useMemo(() => new Map(data.alliances.map((a) => [a.aid, a])), [data.alliances]);
  const byUid = useMemo(() => new Map(data.cities.map((c) => [c.uid, c])), [data.cities]);
  const tagColor = useCallback((tag: string | null) => (tag ? TRACKED[Math.max(0, tags.indexOf(tag)) % TRACKED.length] : OTHER), [tags]);
  const pickedAid = sel?.kind === "alliance" ? sel.a.aid : null;
  const colorOf = useCallback((c: { tag: string | null; aid: number | null }) =>
    c.tag ? tagColor(c.tag) : c.aid != null && c.aid === pickedAid ? PICKED : OTHER, [tagColor, pickedAid]);

  const visible = useMemo(() => data.cities.filter((c) =>
    (c.tag ? !hiddenTags.includes(c.tag) : layers.others || c.aid === pickedAid) && (!shieldOnly || left(c.shieldUntil, now))),
  [data.cities, hiddenTags, layers.others, pickedAid, shieldOnly, now]);
  const maxPower = useMemo(() => Math.max(1, ...data.cities.map((c) => c.power ?? 0)), [data.cities]);

  // Alliance clusters: median position of each alliance with enough cities, for territory labels.
  const clusters = useMemo(() => {
    const groups = new Map<number, MapCity[]>();
    for (const c of data.cities) if (c.aid != null) groups.set(c.aid, [...(groups.get(c.aid) ?? []), c]);
    const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
    return [...groups].filter(([, cs]) => cs.length >= 6).map(([aid, cs]) => ({
      aid, n: cs.length, x: med(cs.map((c) => c.x)), y: med(cs.map((c) => c.y)), cities: cs,
      tag: cs.find((c) => c.tag)?.tag ?? null, a: allianceOf.get(aid),
    })).sort((a, b) => b.n - a.n);
  }, [data.cities, allianceOf]);

  const needle = q.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const found = useMemo(() => {
    if (needle.length < 2) return { cities: [] as MapCity[], alliances: [] as MapAlliance[] };
    return {
      alliances: data.alliances.filter((a) => a.abbr.toLowerCase().startsWith(needle) || a.name?.toLowerCase().includes(needle)).slice(0, 3),
      cities: data.cities.filter((c) => c.name.toLowerCase().includes(needle)).sort((a, b) => (b.power ?? 0) - (a.power ?? 0)).slice(0, 8),
    };
  }, [data.alliances, data.cities, needle]);

  const clamp = (v: View): View => {
    const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k)), span = S / k;
    return { k, x: Math.min(S - span, Math.max(0, v.x)), y: Math.min(S - span, Math.max(0, v.y)) };
  };
  const zoomAt = useCallback((f: number, fx = 0.5, fy = 0.5) => setView((v) => {
    const span = S / v.k, k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * f)), next = S / k;
    return clamp({ k, x: v.x + fx * (span - next), y: v.y + fy * (span - next) });
  }), []);
  const centerOn = useCallback((p: Pt, k: number) => { const span = S / k; setView(clamp({ k, x: p[0] - span / 2, y: p[1] - span / 2 })); }, []);
  const frame = useCallback((cs: { x: number; y: number }[], maxK = 6) => {
    if (!cs.length) { setView({ k: 1, x: 0, y: 0 }); return; }
    const q = (xs: number[], f: number) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * f)];
    const pts = cs.map((c) => proj(c.x, c.y)), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = q(xs, 0.05), x1 = q(xs, 0.95), y0 = q(ys, 0.05), y1 = q(ys, 0.95);
    centerOn([(x0 + x1) / 2, (y0 + y1) / 2], Math.min(maxK, Math.max(1, S / (Math.max(x1 - x0, y1 - y0, 20) * 2.2))));
  }, [proj, centerOn]);

  // Open on the player the page was opened for, or framed on our cities.
  useEffect(() => {
    const c = focus != null ? byUid.get(focus) : null;
    if (c) { centerOn(proj(c.x, c.y), 8); setSel({ kind: "city", c }); return; } // eslint-disable-line react-hooks/set-state-in-effect -- one-time focus from the URL
    frame(data.cities.filter((x) => x.tag));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on first load
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const span = S / view.k;
  const unit = span / width; // map units per screen pixel
  const k = view.k;

  // ---- layers that don't change while panning ----
  const zones = useMemo(() => {
    const u = S / k / width;
    const [cx, cy] = proj(C, C), s = u * Math.min(40, Math.max(18, 6 * k));
    return (
      <g>
        {ZONES.map((z, i) => {
          const pts = ([[C - z.h, C - z.h], [C + z.h, C - z.h], [C + z.h, C + z.h], [C - z.h, C + z.h]] as Pt[]).map(([x, y]) => proj(x, y));
          return <polygon key={i} points={pts.map((p) => p.join(",")).join(" ")}
            style={{ fill: z.tint ? `color-mix(in oklab, var(--color-brand) ${z.tint}%, #0f0f12)` : "#0f0f12", stroke: i ? "color-mix(in oklab, var(--color-brand) 25%, transparent)" : "var(--color-border)" }}
            strokeWidth={u * (i ? 1 : 1.5)} strokeDasharray={i && i < ZONES.length - 1 ? `${u * 6} ${u * 4}` : undefined} />;
        })}
        <Castle x={cx - s / 2} y={cy - s / 2} width={s} height={s} style={{ color: "var(--color-brand)" }} strokeWidth={1.5} />
      </g>
    );
  }, [proj, k, width]);

  const grid = useMemo(() => {
    const u = S / k / width, step = k >= 8 ? 25 : k >= 3 ? 50 : 100;
    const ls: React.ReactNode[] = [];
    for (let v = 0; v <= S; v += step) {
      const a = proj(v, 0), b = proj(v, S), c = proj(0, v), d = proj(S, v);
      ls.push(<line key={`x${v}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />, <line key={`y${v}`} x1={c[0]} y1={c[1]} x2={d[0]} y2={d[1]} />);
    }
    return <g style={{ stroke: "rgb(255 255 255 / 0.045)" }} strokeWidth={u}>{ls}</g>;
  }, [proj, k, width]);

  const territory = useMemo(() => {
    if (!layers.territory) return null;
    const u = S / k / width, r = Math.max(9, u * 6);
    return clusters.map((g) => {
      const col = g.tag ? tagColor(g.tag) : g.aid === pickedAid ? PICKED : OTHER;
      return (
        <g key={g.aid} opacity={g.tag || g.aid === pickedAid ? 0.2 : 0.07} style={{ fill: col }}>
          {g.cities.map((c) => { const [x, y] = proj(c.x, c.y); return <circle key={c.uid} cx={x} cy={y} r={r} />; })}
        </g>
      );
    });
  }, [layers.territory, clusters, proj, k, width, tagColor, pickedAid]);

  const cityLayer = useMemo(() => {
    const u = S / k / width;
    const mineOf = (c: MapCity) => !!c.tag || c.aid === pickedAid;
    const order = [...visible].sort((a, b) => Number(mineOf(a)) - Number(mineOf(b)));
    return order.map((c) => {
      const [x, y] = proj(c.x, c.y);
      const mine = mineOf(c);
      const r = u * ((mine ? 3 : 2.2) + (mine ? 5 : 3.5) * Math.sqrt((c.power ?? 0) / maxPower));
      // Shield and burn rings for everyone else only once zoomed in, to keep the overview calm.
      const rings = mine || k >= 3;
      const shield = rings && left(c.shieldUntil, now), burn = rings && left(c.burnUntil, now);
      const id = String(c.uid);
      return [
        burn && <circle key={`b${id}`} data-uid={id} cx={x} cy={y} r={r + u * 4} style={{ fill: `color-mix(in oklab, ${BURN} 40%, transparent)` }} />,
        shield && <circle key={`s${id}`} cx={x} cy={y} r={r + u * 2.2} fill="none" className="pointer-events-none" style={{ stroke: SHIELD }} strokeWidth={u * 1.3} />,
        // the outline doubles as a bigger hit area: a wide stroke in the background color
        <circle key={id} data-uid={id} cx={x} cy={y} r={r} style={{ fill: colorOf(c), opacity: mine ? 1 : 0.75, stroke: "#09090b" }}
          strokeWidth={mine || k >= 3 ? u * 0.8 : u * 0.5} />,
        (mine || k >= 6) && <circle key={`h${id}`} data-uid={id} cx={x} cy={y} r={Math.max(r, u * 7)} fill="transparent" />,
      ];
    });
  }, [visible, proj, k, width, maxPower, now, colorOf, pickedAid]);

  const outpostLayer = useMemo(() => {
    if (!layers.outposts) return null;
    const u = S / k / width;
    return data.outposts.map((o) => {
      const [x, y] = proj(o.x, o.y), r = u * (8 + (o.level ?? 1) * 1.6);
      const ownA = o.ownerAid != null ? allianceOf.get(o.ownerAid) : undefined;
      const col = ownA?.tag ? tagColor(ownA.tag) : o.ownerAid != null && o.ownerAid === pickedAid ? PICKED : "#a1a1aa";
      const open = o.state === "vulnerable" || o.state === "capturing";
      const s = r * 1.05;
      return (
        <g key={o.id} data-outpost={o.id} className="cursor-pointer">
          <rect x={x - r} y={y - r} width={r * 2} height={r * 2} rx={u * 2} transform={`rotate(45 ${x} ${y})`}
            style={{ fill: "#141418", stroke: open ? OPEN : col }} strokeWidth={u * (open ? 2 : 1.4)}
            strokeDasharray={o.state === "capturing" ? `${u * 3} ${u * 2}` : undefined} />
          <OutpostGlyph name={o.name} x={x - s / 2} y={y - s / 2} width={s} height={s} style={{ color: col }} strokeWidth={2} />
          {k >= 3 && o.ownerAbbr && (
            <text x={x} y={y + r * 1.45 + u * 9} textAnchor="middle" fontSize={u * 9.5} className="pointer-events-none font-mono font-semibold"
              style={{ fill: col, paintOrder: "stroke", stroke: "#09090b", strokeWidth: u * 3 }}>{o.ownerAbbr}</text>
          )}
        </g>
      );
    });
  }, [layers.outposts, data.outposts, proj, k, width, allianceOf, tagColor, pickedAid]);

  const clusterLabels = useMemo(() => {
    if (k >= 7) return null;
    const u = S / k / width, limit = k < 2 ? 25 : 60;
    return clusters.slice(0, limit).map((g) => {
      const [x, y] = proj(g.x, g.y);
      const col = g.tag ? tagColor(g.tag) : g.aid === pickedAid ? PICKED : "#d4d4d8";
      return (
        <text key={g.aid} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize={u * (g.tag ? 13 : 10.5)}
          data-aid={g.aid} className="cursor-pointer font-mono font-bold"
          style={{ fill: col, paintOrder: "stroke", stroke: "rgb(9 9 11 / 0.85)", strokeWidth: u * 3.5, opacity: g.tag || g.aid === pickedAid ? 1 : 0.8 }}>
          [{g.a?.abbr ?? g.aid}]
        </text>
      );
    });
  }, [k, width, clusters, proj, tagColor, pickedAid]);

  // Names: only when zoomed in, and only for cities in view.
  const names = (() => {
    const list = k >= 14 ? visible : sel?.kind === "city" ? [sel.c] : [];
    return list.map((c) => {
      const [x, y] = proj(c.x, c.y);
      if (x < view.x - 20 || x > view.x + span + 20 || y < view.y - 20 || y > view.y + span + 20) return null;
      const mine = !!c.tag;
      return (
        <text key={c.uid} x={x} y={y - unit * 9} textAnchor="middle" fontSize={unit * (mine ? 10 : 9)} className="pointer-events-none"
          style={{ fill: mine ? "var(--color-foreground)" : "#c4c4cc", paintOrder: "stroke", stroke: "#09090b", strokeWidth: unit * 3 }}>{c.name}</text>
      );
    });
  })();

  const rings = (sel?.kind === "city" ? [sel.c] : found.cities).map((h) => {
    const [x, y] = proj(h.x, h.y);
    return <circle key={h.uid} cx={x} cy={y} r={unit * 11} fill="none" className="pointer-events-none" style={{ stroke: "var(--color-foreground)" }} strokeWidth={unit * 1.6} />;
  });

  // ---- pointer handling (one set of handlers for the whole map) ----
  const target = (e: React.PointerEvent | React.MouseEvent): Sel | null => {
    const el = (e.target as Element).closest("[data-uid],[data-outpost],[data-aid]") as SVGElement | null;
    if (!el) return null;
    const d = el.dataset;
    if (d.uid) { const c = byUid.get(Number(d.uid)); return c ? { kind: "city", c } : null; }
    if (d.outpost) { const o = data.outposts.find((x) => x.id === Number(d.outpost)); return o ? { kind: "outpost", o } : null; }
    if (d.aid) { const a = allianceOf.get(Number(d.aid)); return a ? { kind: "alliance", a } : null; }
    return null;
  };
  const onDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) > 3) { d.moved = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
      if (d.moved) { setHover(null); setView(clamp({ k: view.k, x: d.vx - dx * unit, y: d.vy - dy * unit })); return; }
    }
    const t = target(e), r = box.current!.getBoundingClientRect();
    const [gx, gy] = unprojT(view.x + (e.clientX - r.left) * unit, view.y + (e.clientY - r.top) * unit, tilted);
    setCursor(gx >= 0 && gx <= S && gy >= 0 && gy <= S ? [Math.round(gx), Math.round(gy)] : null);
    setHover(t ? { sel: t, px: e.clientX - r.left, py: e.clientY - r.top } : null);
  };
  const onUp = () => { setTimeout(() => { drag.current = null; }, 0); };
  const pickAlliance = (a: MapAlliance) => { setSel({ kind: "alliance", a }); frame(clusters.find((g) => g.aid === a.aid)?.cities ?? [], 10); };
  const pickCity = (c: MapCity) => { centerOn(proj(c.x, c.y), Math.max(view.k, 8)); setSel({ kind: "city", c }); };
  const onClick = (e: React.MouseEvent) => {
    if (drag.current?.moved) return;
    const t = target(e);
    if (t?.kind === "alliance") pickAlliance(t.a); else setSel(t);
  };

  const toggleTilt = () => {
    // Keep the same spot in the middle of the view: back to game coordinates, then into the other view.
    const [gx, gy] = unprojT(view.x + span / 2, view.y + span / 2, tilted);
    setTilted(!tilted);
    centerOn(projT(gx, gy, !tilted), view.k);
  };

  const shielded = data.cities.filter((c) => left(c.shieldUntil, now)).length;
  const burning = data.cities.filter((c) => left(c.burnUntil, now)).length;
  const openOutposts = data.outposts.filter((o) => o.state === "vulnerable" || o.state === "capturing").length;
  const abbr = (aid: number | null) => (aid != null ? allianceOf.get(aid)?.abbr ?? null : null);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <Toggle key={t} on={!hiddenTags.includes(t)} onClick={() => setHiddenTags((h) => (h.includes(t) ? h.filter((x) => x !== t) : [...h, t]))}>
              <span className="size-2.5 rounded-full" style={{ background: tagColor(t) }} />[{t}]
            </Toggle>
          ))}
          <Toggle on={layers.others} onClick={() => setLayers((l) => ({ ...l, others: !l.others }))}>
            <span className="size-2.5 rounded-full" style={{ background: OTHER }} />Everyone else
          </Toggle>
          <Toggle on={layers.outposts} onClick={() => setLayers((l) => ({ ...l, outposts: !l.outposts }))}>
            <span className="size-2.5 rotate-45 rounded-[2px] border border-foreground/60" />Outposts
          </Toggle>
          <Toggle on={layers.territory} onClick={() => setLayers((l) => ({ ...l, territory: !l.territory }))}>Territory</Toggle>
          <Toggle on={shieldOnly} onClick={() => setShieldOnly((v) => !v)}>
            <Shield className="size-3.5" style={{ color: SHIELD }} />Shielded
          </Toggle>
          <Toggle on={tilted} onClick={toggleTilt}>Tilted view</Toggle>
          <div className="relative ml-auto w-full sm:w-60">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a player or alliance"
              className="h-8 w-full rounded-md border bg-well pr-2 pl-8 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                const a = found.alliances[0], c = found.cities[0];
                if (a && (!c || a.abbr.toLowerCase() === needle)) pickAlliance(a); else if (c) pickCity(c);
                setQ("");
              }} />
            {(found.cities.length > 0 || found.alliances.length > 0) && (
              <ul className="absolute inset-x-0 top-9 z-20 max-h-72 overflow-auto rounded-md border bg-popover p-1 shadow-xl">
                {found.alliances.map((a) => (
                  <li key={`a${a.aid}`}>
                    <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
                      onClick={() => { pickAlliance(a); setQ(""); }}>
                      <Shield className="size-4 text-muted-foreground" />
                      <span className="font-mono font-semibold">[{a.abbr}]</span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">{a.name}</span>
                    </button>
                  </li>
                ))}
                {found.cities.map((c) => (
                  <li key={c.uid}>
                    <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
                      onClick={() => { pickCity(c); setQ(""); }}>
                      <span className="size-2.5 flex-none rounded-full" style={{ background: colorOf(c) }} />
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{abbr(c.aid) ? `[${abbr(c.aid)}] ` : ""}{c.x},{c.y}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div ref={box}
          className="relative aspect-square w-full cursor-grab touch-none overflow-hidden rounded-xl border bg-[#09090b] select-none active:cursor-grabbing"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => { setHover(null); setCursor(null); }} onClick={onClick}>
          <svg viewBox={`${view.x} ${view.y} ${span} ${span}`} className="size-full" role="img" aria-label="Kingdom map">
            {layers.zones && zones}
            {grid}
            {territory}
            {outpostLayer}
            {cityLayer}
            {clusterLabels}
            {rings}
            {names}
          </svg>
          {/* grain and edge shading over the map */}
          <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.08] mix-blend-overlay"
            style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")" }} />
          <div aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_80px_20px_rgb(0_0_0/0.55)]" />

          {cursor && (
            <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              X {cursor[0]} · Y {cursor[1]}
            </div>
          )}

          <div className="absolute top-2 right-2 flex flex-col gap-1" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
            <MapButton label="Zoom in" onClick={() => zoomAt(1.6)}><Plus /></MapButton>
            <MapButton label="Zoom out" onClick={() => zoomAt(1 / 1.6)}><Minus /></MapButton>
            <MapButton label="Whole kingdom" onClick={() => setView({ k: 1, x: 0, y: 0 })}><Locate /></MapButton>
          </div>

          {hover && <Tip sel={hover.sel} x={hover.px} y={hover.py} w={width} now={now} abbr={abbr} />}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Drag to pan, scroll or use the buttons to zoom; click an alliance tag to highlight it. Dot size follows power.
          The zone rings are inferred from where the outposts sit, not taken from the game.
        </p>
      </div>

      <aside className="flex flex-col gap-3">
        {sel ? <Detail sel={sel} now={now} data={data} tagColor={tagColor} abbr={abbr} onClose={() => setSel(null)}
          ownerSince={ownerSince} historySince={historySince} />
          : <div className="rounded-lg border bg-card p-3 text-sm text-muted-foreground">Click a city, an outpost or an alliance tag for details.</div>}
        <div className="rounded-lg border bg-card p-3 text-sm">
          <div className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">On the map</div>
          <ul className="grid gap-1.5">
            {tags.map((t) => (
              <Row key={t} swatch={<span className="size-2.5 rounded-full" style={{ background: tagColor(t) }} />}
                label={<span className="font-mono font-semibold">[{t}]</span>} value={data.cities.filter((c) => c.tag === t).length} />
            ))}
            <Row swatch={<span className="size-2.5 rounded-full" style={{ background: OTHER }} />} label="Everyone else" value={data.cities.filter((c) => !c.tag).length} />
            <Row swatch={<span className="size-3 rounded-full border-[1.5px]" style={{ borderColor: SHIELD }} />} label="Shielded" value={shielded} />
            <Row swatch={<span className="size-3 rounded-full" style={{ background: `color-mix(in oklab, ${BURN} 55%, transparent)` }} />} label="Burning" value={burning} />
            <Row swatch={<span className="ml-0.5 size-2.5 rotate-45 rounded-[2px] border" style={{ borderColor: OPEN }} />} label="Outposts open to attack" value={openOutposts} />
          </ul>
        </div>
      </aside>
    </div>
  );
}

function Row({ swatch, label, value }: { swatch: React.ReactNode; label: React.ReactNode; value: number }) {
  return <li className="flex items-center gap-2">{swatch}{label}<span className="ml-auto font-mono text-muted-foreground">{value.toLocaleString()}</span></li>;
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn("inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium transition-colors",
        on ? "bg-accent text-foreground" : "text-muted-foreground opacity-60 hover:opacity-100")}>
      {children}
    </button>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className="flex size-8 items-center justify-center rounded-md border bg-popover/90 text-muted-foreground backdrop-blur hover:text-foreground [&_svg]:size-4">
      {children}
    </button>
  );
}

const Tip = memo(function Tip({ sel, x, y, w, now, abbr }: { sel: Sel; x: number; y: number; w: number; now: number; abbr: (aid: number | null) => string | null }) {
  const flip = x > w - 220;
  return (
    <div className="pointer-events-none absolute z-10 max-w-60 rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-xl"
      style={{ left: flip ? undefined : x + 14, right: flip ? w - x + 14 : undefined, top: y + 14 }}>
      {sel.kind === "city" ? <>
        <div className="font-semibold">{sel.c.name} {abbr(sel.c.aid) && <span className="font-mono text-muted-foreground">[{abbr(sel.c.aid)}]</span>}</div>
        <div className="font-mono text-muted-foreground">{fmtPower(sel.c.power)} · X {sel.c.x}, Y {sel.c.y}</div>
        {left(sel.c.shieldUntil, now) && <div style={{ color: SHIELD }}>Shield, {left(sel.c.shieldUntil, now)} left</div>}
        {left(sel.c.burnUntil, now) && <div style={{ color: BURN }}>Burning, {left(sel.c.burnUntil, now)} left</div>}
      </> : sel.kind === "outpost" ? <>
        <div className="font-semibold">{sel.o.name}</div>
        <div className="text-muted-foreground">{sel.o.ownerAbbr ? `[${sel.o.ownerAbbr}]` : "Unowned"} · {sel.o.state ?? "unknown"}</div>
      </> : <>
        <div className="font-mono font-semibold">[{sel.a.abbr}]</div>
        <div className="text-muted-foreground">{sel.a.name ?? ""}{sel.a.rank ? ` · #${sel.a.rank}` : ""}</div>
      </>}
    </div>
  );
});

function Detail({ sel, now, data, tagColor, abbr, onClose, ownerSince, historySince }: {
  sel: Sel; now: number; data: MapData; tagColor: (t: string | null) => string; abbr: (aid: number | null) => string | null; onClose: () => void;
  ownerSince: Record<number, string>; historySince: string | null;
}) {
  const rows: [string, React.ReactNode][] = [];
  let head: React.ReactNode;
  const allianceLink = (aid: number | null, tag?: string | null) => {
    const a = abbr(aid);
    if (!a) return "none";
    return <Link href={tag ? `/${tag}` : `/kingdom/${aid}`} className="font-mono font-semibold hover:underline">[{a}]</Link>;
  };
  if (sel.kind === "city") {
    const c = sel.c, shield = left(c.shieldUntil, now), burn = left(c.burnUntil, now);
    head = (
      <Link href={`/member/${c.uid}`} className="group flex min-w-0 items-center gap-2.5">
        <Avatar src={c.avatar ?? null} name={c.name} size={36} />
        <div className="min-w-0">
          <div className="truncate font-semibold group-hover:underline">{c.name}</div>
          <div className="font-mono text-xs" style={{ color: c.tag ? tagColor(c.tag) : undefined }}>
            {abbr(c.aid) ? `[${abbr(c.aid)}]` : "No alliance"}{c.rank != null ? ` · R${c.rank}` : ""}
          </div>
        </div>
      </Link>
    );
    rows.push(["Alliance", allianceLink(c.aid, c.tag)], ["Power", fmtPower(c.power)], ["Town Center", c.tc ?? "–"], ["City", `X ${c.x}, Y ${c.y}`],
      ["Shield", shield ? <span style={{ color: SHIELD }} className="inline-flex items-center gap-1"><Shield className="size-3.5" />{shield} left</span> : "none"],
      ["Burning", burn ? <span style={{ color: BURN }} className="inline-flex items-center gap-1"><Flame className="size-3.5" />{burn} left</span> : "no"],
      ["As of", when(c.seenAt)]);
  } else if (sel.kind === "outpost") {
    const o = sel.o, t = left(o.endTime, now);
    head = <div className="flex items-center gap-2"><OutpostGlyph name={o.name} className="size-5 text-muted-foreground" /><div><div className="font-semibold">{o.name}</div><div className="text-xs text-muted-foreground">Outpost #{o.id}</div></div></div>;
    const took = ownerSince[o.id];
    rows.push(["Owner", o.ownerAid ? allianceLink(o.ownerAid) : "none"],
      ...(o.ownerAid ? [["Held since", took ? when(took) : historySince ? `before ${when(historySince)}` : "not recorded yet"] as [string, string]] : []),
      ["State", o.state ?? "unknown"],
      ...(t ? [[o.state === "protected" ? "Protected for" : "Timer", t] as [string, string]] : []),
      ["Buff", o.buff ?? "–"], ["Location", `X ${o.x}, Y ${o.y}`], ["As of", when(o.fetchedAt)]);
  } else {
    const a = sel.a, cs = data.cities.filter((c) => c.aid === a.aid);
    head = <div><div className="font-mono text-base font-semibold">[{a.abbr}]</div><div className="text-xs text-muted-foreground">{a.name}</div></div>;
    rows.push(["Kingdom rank", a.rank ? `#${a.rank}` : "–"], ["Power", fmtPower(a.power)], ["Cities on map", cs.length],
      ["Shielded", cs.filter((c) => left(c.shieldUntil, now)).length], ["Burning", cs.filter((c) => left(c.burnUntil, now)).length],
      ["Outposts held", data.outposts.filter((o) => o.ownerAid === a.aid).length],
      ["Page", <Link key="p" href={a.tag ? `/${a.tag}` : `/kingdom/${a.aid}`} className="hover:underline">Open →</Link>]);
  }
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="mb-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">{head}</div>
        <button type="button" onClick={onClose} aria-label="Close" className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-right font-mono">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
