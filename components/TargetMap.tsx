"use client";

// /kvk/map: the opponent's cities on the game's diamond grid, coloured by how good a target each is, with the
// best ones numbered and listed below. Grading happens here so switching who leads or how TG levels count is instant.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, Castle, Check, Locate, Minus, Plus, Shield, Swords, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { fmt } from "@/lib/format";
import type { EnemyCity } from "@/lib/kvkMap";
import { bestGrade, tcLabel, worth, type Grade, type Leader, type TgCount } from "@/lib/kvkTargets";
import { cn } from "@/lib/utils";
import { PlayerPicker } from "./ComparePicker";
import { Empty, Section } from "./kit";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, STICKY, TH } from "./table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const S = 1200, C = S / 2;           // the kingdom grid (MAP_SIZE in lib/map.ts), with the castle in the middle
const MIN_ZOOM = 1, MAX_ZOOM = 60;
const NUMBERED = 20;                 // targets that get a number on the map
const SHIELD = "#7dd3fc";
const ME_KEY = "kvk-map-me";         // the last player picked here, so the page opens on them next time
const GRADES: Record<Grade, { label: string; color: string; icon: LucideIcon; text: string }> = {
  good: { label: "Good target", color: "var(--color-good)", icon: Check, text: "text-good" },
  close: { label: "Close fight", color: "var(--color-warn)", icon: Swords, text: "text-warn" },
  strong: { label: "Too strong", color: "var(--color-bad)", icon: TriangleAlert, text: "text-bad" },
  none: { label: "No points", color: "#6b6b75", icon: Ban, text: "text-muted-foreground" },
};
const ORDER: Grade[] = ["good", "close", "strong", "none"];

type Pt = [number, number];
type View = { k: number; x: number; y: number };
type Graded = EnemyCity & { grade: Grade; by: Leader[]; shielded: boolean };

/** Game coordinates to the diamond the game draws: x runs up-right, y up-left. */
const proj = (x: number, y: number): Pt => [C + (x - y) / 2, C + (S - x - y) / 2];
const clamp = (v: View): View => {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k)), span = S / k;
  return { k, x: Math.min(S - span, Math.max(0, v.x)), y: Math.min(S - span, Math.max(0, v.y)) };
};
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
/** The view that fits these cities, ignoring the few that stand far from the rest. */
function fit(cs: { x: number; y: number }[]): View {
  if (!cs.length) return { k: 1, x: 0, y: 0 };
  const pts = cs.map((c) => proj(c.x, c.y)), at = (i: 0 | 1, q: number) => pts.map((p) => p[i]).sort((a, b) => a - b)[Math.floor((pts.length - 1) * q)];
  const x0 = at(0, 0.05), x1 = at(0, 0.95), y0 = at(1, 0.05), y1 = at(1, 0.95);
  const k = Math.min(40, S / (Math.max(x1 - x0, y1 - y0, 12) * 1.35)), span = S / k;
  return clamp({ k, x: (x0 + x1 - span) / 2, y: (y0 + y1 - span) / 2 });
}

export function TargetMap({ cities, me, unknown, leaders, abbr, now }: {
  cities: EnemyCity[]; me: Leader | null; unknown: boolean; leaders: Leader[]; abbr: string; now: number;
}) {
  const router = useRouter();
  const [who, setWho] = useState<"me" | "all">("all");
  const [tg, setTg] = useState<TgCount>("steps");
  const [hidden, setHidden] = useState<Grade[]>([]);
  const [selUid, setSelUid] = useState<number | null>(null);

  // Open on the player picked last time.
  useEffect(() => {
    try {
      if (me) localStorage.setItem(ME_KEY, String(me.uid));
      else if (!unknown) {
        const last = localStorage.getItem(ME_KEY);
        if (last && /^\d+$/.test(last)) router.replace(`/kvk/map?me=${last}`, { scroll: false });
      }
    } catch { /* storage blocked */ }
  }, [me, unknown, router]);

  const graded = useMemo<Graded[]>(() => {
    const by = who === "me" && me ? [me] : leaders;
    const all = cities.map((c) => {
      const b = bestGrade(by, c, tg);
      return { ...c, grade: b.grade, by: b.leaders, shielded: !!c.shieldUntil && Date.parse(c.shieldUntil) > now };
    });
    // Best first: safe wins before close fights, then by what the city could be worth.
    all.sort((a, b) => ORDER.indexOf(a.grade) - ORDER.indexOf(b.grade) || Number(a.shielded) - Number(b.shielded) || worth(b) - worth(a));
    return all;
  }, [cities, leaders, me, who, tg, now]);
  const count = (g: Grade) => graded.filter((c) => c.grade === g).length;
  const sel = graded.find((c) => c.uid === selUid) ?? null;

  const hives = useMemo(() => {
    const m = new Map<number, EnemyCity[]>();
    for (const c of cities) m.set(c.aid, [...(m.get(c.aid) ?? []), c]);
    return [...m].map(([aid, cs]) => ({
      aid, abbr: cs[0].abbr, cities: cs, power: cs.reduce((a, c) => a + c.power, 0), x: median(cs.map((c) => c.x)), y: median(cs.map((c) => c.y)),
    })).sort((a, b) => b.power - a.power);
  }, [cities]);
  const [hive, setHive] = useState<number | null>(hives[0]?.aid ?? null);
  const [view, setView] = useState<View>(() => fit(hives[0]?.cities ?? []));

  // Ranked within the alliance on screen, so its best city is always 1.
  const targets = useMemo(() => graded.filter((c) => (c.grade === "good" || c.grade === "close") && !c.shielded && (hive == null || c.aid === hive)), [graded, hive]);
  const place = useMemo(() => new Map(targets.map((c, i) => [c.uid, i + 1])), [targets]);
  const top = (c: EnemyCity) => (place.get(c.uid) ?? Infinity) <= NUMBERED;

  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 700));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zoomAt = useCallback((f: number, fx = 0.5, fy = 0.5) => setView((v) => {
    const span = S / v.k, k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * f)), next = S / k;
    return clamp({ k, x: v.x + fx * (span - next), y: v.y + fy * (span - next) });
  }), []);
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

  const showHive = (aid: number | null) => { setHive(aid); setView(aid == null ? { k: 1, x: 0, y: 0 } : fit(hives.find((h) => h.aid === aid)!.cities)); };
  const showCity = (c: EnemyCity) => {
    const [x, y] = proj(c.x, c.y);
    setSelUid(c.uid);
    setHive(c.aid);
    setView((v) => { const k = Math.max(v.k, 24), span = S / k; return clamp({ k, x: x - span / 2, y: y - span / 2 }); });
    box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  // One finger or the mouse drags; two fingers zoom.
  const pointers = useRef(new Map<number, Pt>());
  const moved = useRef(false);
  const onDown = (e: React.PointerEvent) => { if (!pointers.current.size) moved.current = false; pointers.current.set(e.pointerId, [e.clientX, e.clientY]); };
  const onMove = (e: React.PointerEvent) => {
    const ps = pointers.current, was = ps.get(e.pointerId);
    if (!was) return;
    const at: Pt = [e.clientX, e.clientY], other = [...ps].find(([id]) => id !== e.pointerId)?.[1];
    if (!moved.current && Math.hypot(at[0] - was[0], at[1] - was[1]) < 4) return;
    if (!moved.current) { moved.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
    ps.set(e.pointerId, at);
    if (other) {
      const r = box.current!.getBoundingClientRect(), d = (p: Pt) => Math.max(1, Math.hypot(p[0] - other[0], p[1] - other[1]));
      zoomAt(d(at) / d(was), ((at[0] + other[0]) / 2 - r.left) / r.width, ((at[1] + other[1]) / 2 - r.top) / r.height);
    } else setView((v) => { const u = S / v.k / width; return clamp({ k: v.k, x: v.x - (at[0] - was[0]) * u, y: v.y - (at[1] - was[1]) * u }); });
  };
  const onUp = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); };
  const onClick = (e: React.MouseEvent) => {
    if (moved.current) return;
    const el = (e.target as Element).closest<SVGElement>("[data-uid],[data-hive]");
    if (el?.dataset.hive) showHive(Number(el.dataset.hive)); else setSelUid(el?.dataset.uid ? Number(el.dataset.uid) : null);
  };

  const { k } = view, span = S / k, u = span / width; // u: map units per screen pixel
  const room = width / span;         // screen pixels per map unit: a phone needs more zoom than a laptop for the same detail
  const far = room < 4;
  const maxPower = useMemo(() => Math.max(1, ...cities.map((c) => c.power)), [cities]);
  const shown = graded.filter((c) => !hidden.includes(c.grade) || c.uid === selUid);
  const inView = shown.filter((c) => { const [x, y] = proj(c.x, c.y), m = u * 20; return x > view.x - m && x < view.x + span + m && y > view.y - m && y < view.y + span + m; });
  const size = (c: EnemyCity) => u * (far ? 1.5 + 2.5 * Math.sqrt(c.power / maxPower) : Math.min(1.5, room / 16) * (3 + 7 * Math.sqrt(c.power / maxPower)));
  const corner = ([[0, 0], [S, 0], [S, S], [0, S]] as Pt[]).map(([x, y]) => proj(x, y).join(",")).join(" ");

  return (
    <>
      <div className="mb-3 grid gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <PlayerPicker to="/kvk/map?me=" placeholder={me ? `Viewing as ${me.name}` : "Your name or ID"} label="Find yourself" />
          <Choice label="Who leads the attack" value={who} onPick={setWho} options={[["all", `Any [${abbr}] leader`], ["me", "I lead"]]} disabled={me ? [] : ["me"]} />
          <Choice label="How TG levels count" value={tg} onPick={setTg} options={[["steps", "TG = 5 levels"], ["levels", "TG = 1 level"]]} />
        </div>
        {unknown && <p className="text-[13px] text-muted-foreground">That player isn&apos;t in our kingdom&apos;s top alliances, so this shows [{abbr}]&apos;s leaders.</p>}
        <p className="text-[13px] text-muted-foreground">
          {who === "me" && me
            ? <><strong className="text-foreground">{me.name}</strong> ({tcLabel(me.tc)}, strength {Math.round(me.score)}) would score on {graded.length - count("none")} of these cities as the leader, {count("good")} of them good targets.{count("good") < 5 && " Join other leaders' rallies for the rest: a rally scores on its leader's level."}</>
            : <>Each city is graded for the best-placed of [{abbr}]&apos;s {leaders.length} strongest members to lead a rally on it.</>}
          {" "}{tg === "steps" ? "Each TG counts as five levels, as the tracker reads them." : "Each TG counts as one level above TC30."} No guide says which is right, so check the event page.
        </p>
        <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          <Chip on={hive == null} onClick={() => showHive(null)}>Whole kingdom</Chip>
          {hives.map((h) => {
            const good = graded.filter((c) => c.aid === h.aid && c.grade === "good" && !c.shielded).length;
            return <Chip key={h.aid} on={hive === h.aid} onClick={() => showHive(h.aid)}><span className="font-mono">[{h.abbr}]</span>{good > 0 && <span className="font-mono text-good" title="Good targets">{good}</span>}</Chip>;
          })}
        </div>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          <div ref={box} className="relative mx-auto aspect-square w-full max-w-[82vh] cursor-grab touch-none overflow-hidden rounded-xl border bg-[#09090b] select-none active:cursor-grabbing"
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={onUp} onClick={onClick}>
            <svg viewBox={`${view.x} ${view.y} ${span} ${span}`} className="size-full" role="img" aria-label="Map of the opponent's cities">
              <polygon points={corner} style={{ fill: "#0f0f12", stroke: "var(--color-border)" }} strokeWidth={u * 1.5} />
              <Castle x={C - u * 11} y={C - u * 11} width={u * 22} height={u * 22} style={{ color: "var(--color-brand)" }} strokeWidth={1.5} />
              {/* weakest grades first, so targets are drawn on top */}
              {[...inView].reverse().sort((a, b) => Number(top(a)) - Number(top(b))).map((c) => {
                const [x, y] = proj(c.x, c.y), r = size(c);
                return (
                  <g key={c.uid} data-uid={c.uid} className="cursor-pointer">
                    <circle cx={x} cy={y} r={Math.max(r, u * (far ? 3 : Math.min(12, room * 0.9)))} fill="transparent" />
                    {c.shielded && <circle cx={x} cy={y} r={r + u * 2.5} fill="none" style={{ stroke: SHIELD }} strokeWidth={u * 1.5} />}
                    <circle cx={x} cy={y} r={r} style={{ fill: GRADES[c.grade].color, opacity: top(c) ? 1 : c.grade === "none" ? 0.4 : 0.5, stroke: top(c) ? "#fff" : "#09090b" }} strokeWidth={u * (top(c) ? 1.5 : 0.8)} />
                  </g>
                );
              })}
              {far && hives.map((h) => {
                const [x, y] = proj(h.x, h.y);
                return <text key={h.aid} data-hive={h.aid} x={x} y={y - u * 10} textAnchor="middle" fontSize={u * 12} className="cursor-pointer font-mono font-bold"
                  style={{ fill: "var(--color-foreground)", paintOrder: "stroke", stroke: "#09090b", strokeWidth: u * 3.5 }}>[{h.abbr}]</text>;
              })}
              {(room >= 20 ? inView : sel ? [sel] : []).map((c) => {
                const [x, y] = proj(c.x, c.y);
                return <text key={c.uid} x={x} y={y - size(c) - u * 5} textAnchor="middle" fontSize={u * 10} className="pointer-events-none"
                  style={{ fill: c.uid === selUid ? "#fff" : "#c4c4cc", paintOrder: "stroke", stroke: "#09090b", strokeWidth: u * 3 }}>{c.name}</text>;
              })}
              {!far && inView.filter(top).map((c) => {
                const [x, y] = proj(c.x, c.y);
                return <text key={c.uid} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={u * Math.min(10.5, Math.max(8.5, room * 0.7))} className="pointer-events-none font-mono font-bold"
                  style={{ fill: room < 14 ? "#09090b" : "#fff", paintOrder: "stroke", stroke: "#09090b", strokeWidth: room < 14 ? 0 : u * 3 }}>{place.get(c.uid)}</text>;
              })}
              {sel && (() => { const [x, y] = proj(sel.x, sel.y); return <circle cx={x} cy={y} r={size(sel) + u * 5} fill="none" className="pointer-events-none" style={{ stroke: "#fff" }} strokeWidth={u * 1.8} />; })()}
            </svg>
            <div className="absolute top-2 right-2 flex flex-col gap-1" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
              <MapButton label="Zoom in" onClick={() => zoomAt(1.6)}><Plus /></MapButton>
              <MapButton label="Zoom out" onClick={() => zoomAt(1 / 1.6)}><Minus /></MapButton>
              <MapButton label="Whole kingdom" onClick={() => showHive(null)}><Locate /></MapButton>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ORDER.map((g) => {
              const G = GRADES[g], off = hidden.includes(g);
              return (
                <Chip key={g} on={!off} onClick={() => setHidden((h) => (off ? h.filter((x) => x !== g) : [...h, g]))}>
                  <span className="size-2.5 rounded-full" style={{ background: G.color }} />{G.label}<span className="font-mono text-muted-foreground">{count(g)}</span>
                </Chip>
              );
            })}
            <span className="inline-flex h-8 items-center gap-1.5 px-1 text-[13px] text-muted-foreground"><span className="size-3 rounded-full border-[1.5px]" style={{ borderColor: SHIELD }} />Shielded when read</span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">Bigger dots have more power. The {NUMBERED} best targets are bright and numbered, in the same order as the list below. Tap a city for details.</p>
        </div>
        <aside>
          {sel ? <Detail c={sel} place={place.get(sel.uid) ?? null} solo={who === "me"} now={now} onClose={() => setSelUid(null)} />
            : <div className="rounded-lg border bg-card p-3 text-sm text-muted-foreground">Tap a city to see its strength, troops and who can lead on it.</div>}
        </aside>
      </div>

      <TargetList rows={targets} where={hive == null ? null : hives.find((h) => h.aid === hive)?.abbr ?? null}
        solo={who === "me"} onPick={showCity} />
    </>
  );
}

function TargetList({ rows, where, solo, onPick }: { rows: Graded[]; where: string | null; solo: boolean; onPick: (c: EnemyCity) => void }) {
  return (
    <Section flush title={where ? <>Best targets in [{where}]</> : "Best targets"}
      description="Safe wins first, then close fights, each by power and troop tier: stronger troops are worth more points. Tap one to find it on the map.">
      {rows.length ? (
        <ShowMore rows={rows.length} noun="targets">
          <Table className={EDGE}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, STICKY)}>City</TableHead>
                <TableHead className={cn(TH, "text-right")}>X, Y</TableHead>
                <TableHead className={cn(TH, "text-right")}>Power</TableHead>
                <TableHead className={cn(TH, "text-right")}>Strength</TableHead>
                <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Troops</TableHead>
                <TableHead className={cn(TH, "hidden text-right sm:table-cell")}>Level</TableHead>
                {!solo && <TableHead className={cn(TH, "hidden md:table-cell")}>Who can lead</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c, i) => {
                const G = GRADES[c.grade];
                return (
                  <TableRow key={c.uid} className="group/row border-grid hover:bg-well">
                    <TableCell className={cn(STICKY, "max-w-40 sm:max-w-64")}>
                      <button type="button" onClick={() => onPick(c)} className="flex w-full min-w-0 items-center gap-2 text-left">
                        <span className="w-6 flex-none text-right font-mono text-xs text-muted-foreground">{i + 1}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium group-hover/row:underline">{c.name}</span>
                          <span className={cn("flex items-center gap-1 text-[11px]", G.text)}><G.icon className="size-3" aria-hidden />{G.label} <span className="font-mono text-muted-foreground">[{c.abbr}]</span></span>
                        </span>
                      </button>
                    </TableCell>
                    <TableCell className={NUM}>{c.x}, {c.y}</TableCell>
                    <TableCell className={NUM}>{fmt(c.power)}</TableCell>
                    <TableCell className={NUM}>{Math.round(c.score)}</TableCell>
                    <TableCell className={cn(NUM, "hidden sm:table-cell")}>{c.troop}</TableCell>
                    <TableCell className={cn(NUM, "hidden sm:table-cell")}>{tcLabel(c.tc)}</TableCell>
                    {!solo && <TableCell className="hidden max-w-64 truncate text-[13px] md:table-cell">{names(c.by)}</TableCell>}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </ShowMore>
      ) : <Empty>{solo ? "You don't have a city here you'd score on and beat as the leader. Join rallies, or switch to any leader above." : "Nobody here can be beaten for points."}</Empty>}
    </Section>
  );
}

const names = (ls: Leader[], n = 3) => ls.slice(0, n).map((l) => l.name).join(", ") + (ls.length > n ? ` +${ls.length - n}` : "");

function Detail({ c, place, solo, now, onClose }: { c: Graded; place: number | null; solo: boolean; now: number; onClose: () => void }) {
  const G = GRADES[c.grade], hours = c.shieldUntil ? (Date.parse(c.shieldUntil) - now) / 3_600_000 : 0;
  const rows: [string, React.ReactNode][] = [
    ["City", `X ${c.x}, Y ${c.y}`], ["Power", fmt(c.power)], ["Strength", Math.round(c.score)], ["Best troops", c.troop], ["Level", tcLabel(c.tc)],
    ["Kills this week", fmt(c.killsWeek)], ["Playing lately", c.quiet == null ? "–" : c.quiet ? "quiet for 3 days" : "yes"],
    ["Shield", c.shielded ? <span className="inline-flex items-center gap-1" style={{ color: SHIELD }}><Shield className="size-3.5" />{hours < 1 ? "under 1h" : `${Math.floor(hours)}h`} left</span> : "none when read"],
  ];
  const why: Record<Grade, string> = {
    good: solo ? "You're at least a quarter stronger." : "At least one leader is a quarter stronger or more.",
    close: "Ahead, but not by much: full rally only, and scout first.",
    strong: "An even fight at best for anyone who'd score on them.",
    none: "Out of Town Center range, so beating them scores nothing.",
  };
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="mb-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link href={`/member/${c.uid}`} className="block truncate font-semibold hover:underline">{c.name}</Link>
          <div className="font-mono text-xs text-muted-foreground">[{c.abbr}]{place != null && ` · target #${place}`}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex size-8 flex-none items-center justify-center text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
      </div>
      <p className="mb-3 text-[13px]"><span className={cn("inline-flex items-center gap-1 font-semibold", G.text)}><G.icon className="size-3.5" aria-hidden />{G.label}.</span> <span className="text-muted-foreground">{why[c.grade]}</span></p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([label, v]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-mono">{v}</dd></div>)}
      </dl>
      {!solo && c.by.length > 0 && <p className="mt-3 border-t pt-2.5 text-[13px]"><span className="text-muted-foreground">Can lead, strongest first: </span>{names(c.by, 6)}</p>}
    </div>
  );
}

function Choice<T extends string>({ label, value, options, onPick, disabled = [] }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void; disabled?: T[] }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-md border p-0.5">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} disabled={disabled.includes(v)} onClick={() => onPick(v)} title={disabled.includes(v) ? "Find yourself first" : undefined}
          className="h-8 rounded px-2.5 text-[13px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-40 aria-pressed:bg-accent aria-pressed:text-foreground">{text}</button>
      ))}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn("inline-flex h-8 flex-none items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium transition-colors", on ? "bg-accent text-foreground" : "text-muted-foreground opacity-70 hover:opacity-100")}>
      {children}
    </button>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className="flex size-8 items-center justify-center rounded-md border bg-popover/90 text-muted-foreground backdrop-blur hover:text-foreground [&_svg]:size-4">{children}</button>
  );
}
