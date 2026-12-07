// One player's recorded events, newest first: alliance joins, leaves and switches, renames, rank changes,
// Town Center upgrades, city relocations, VIP levels and hero upgrades, each on the day we first saw it.
import { db, type ProfileRow } from "./db.ts";
import { NO_ALLIANCE } from "./config.ts";
import { dayKey } from "./days.ts";
import type { Hero } from "./profile.ts";
import { blobs, heroDiff } from "./readiness.ts";
import type { MemberHistory, MemberHistoryPoint } from "./stats.ts";

export type TimelineKind =
  | "seen" | "joined" | "left" | "moved" | "name" | "promoted" | "demoted" | "tc" | "city" | "vip" | "hero" | "lineup";
/** Text with alliance links mixed in. */
export type Part = string | { label: string; href: string | null };
export type TimelineEvent = { date: string; since: string | null; kind: TimelineKind; parts: Part[]; details?: string[] };

const where = (p: MemberHistoryPoint): Part | null => {
  if (p.tag) return { label: `[${p.tag}]`, href: `/${p.tag}` };
  if (!p.outside) return null;
  if (p.outside === NO_ALLIANCE) return "no alliance";
  const label = /^[A-Za-z0-9]{2,5}$/.test(p.outside) ? `[${p.outside}]` : p.outside;
  return { label, href: p.aid ? `/kingdom/${p.aid}` : null };
};
const key = (p: Part | null) => (p == null ? null : typeof p === "string" ? p : p.label);

export async function getTimeline(uid: number, m: MemberHistory): Promise<TimelineEvent[]> {
  const out: TimelineEvent[] = [];

  // Alliance, rank and Town Center, from the daily history (days we have no sighting for are skipped).
  const known = m.history.filter((p) => p.tag || p.outside || p.power != null);
  known.forEach((p, i) => {
    const prev = known[i - 1];
    const here = where(p);
    if (!prev) {
      out.push({ date: p.date, since: null, kind: "seen", parts: here ? ["First seen in ", here] : ["First seen"] });
      return;
    }
    const was = where(prev);
    const ev = (kind: TimelineKind, parts: Part[], details?: string[]) => out.push({ date: p.date, since: prev.date, kind, parts, details });
    if (key(here) !== key(was) && here && was) {
      if (here === "no alliance") ev("left", ["Left ", was]);
      else if (was === "no alliance") ev("joined", ["Joined ", here]);
      else ev("moved", ["Moved from ", was, " to ", here]);
    } else if (p.tag && prev.tag === p.tag && p.rank != null && prev.rank != null && p.rank !== prev.rank) {
      ev(p.rank > prev.rank ? "promoted" : "demoted", [`${p.rank > prev.rank ? "Promoted" : "Demoted"} to R${p.rank}`], [`was R${prev.rank}`]);
    }
    if (p.tc != null && prev.tc != null && p.tc > prev.tc) ev("tc", [`Town Center ${p.tc}`], [`up from ${prev.tc}`]);
  });

  // Renames: each name run after the first starts with a rename.
  m.names.forEach((n, i) => {
    if (i === 0) return;
    out.push({ date: n.from, since: m.names[i - 1].to, kind: "name", parts: [`Renamed to ${n.name}`], details: [`was ${m.names[i - 1].name}`] });
  });

  // Full profiles: city moves, VIP and hero upgrades between consecutive captures.
  const { rows } = await (await db()).query<ProfileRow & { taken_at: string }>(
    `SELECT p.*, s.taken_at FROM roster.member_profiles p JOIN roster.snapshots s ON s.id = p.snapshot_id
     WHERE p.uid = $1 ORDER BY s.taken_at`, [uid]);
  const heroBlobs = await blobs(rows.map((r) => r.heroes_hash));
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    const date = dayKey(b.taken_at), since = dayKey(a.taken_at);
    if (a.x != null && b.x != null && (a.x !== b.x || a.y !== b.y))
      out.push({ date, since, kind: "city", parts: [`Moved city to X ${b.x}, Y ${b.y}`], details: [`was X ${a.x}, Y ${a.y}`] });
    if (a.vip != null && b.vip != null && b.vip > a.vip)
      out.push({ date, since, kind: "vip", parts: [`VIP ${b.vip}`], details: [`up from ${a.vip}`] });
    if (a.heroes_hash && b.heroes_hash && a.heroes_hash !== b.heroes_hash) {
      // Only real upgrades: a value that rose from a non-zero start. Gear moved between heroes or a
      // lineup swap shows up as drops and jumps from zero, so a hero with any drop counts as reshuffled.
      const changes = heroDiff((heroBlobs.get(a.heroes_hash) ?? []) as Hero[], (heroBlobs.get(b.heroes_hash) ?? []) as Hero[]);
      const n = (v: string) => { const x = v.match(/\d+/); return x ? Number(x[0]) : null; };
      const byHero = new Map<string, string[]>();
      const reshuffled = new Set<string>();
      for (const c of changes) {
        const from = n(c.from), to = n(c.to);
        if (from == null || to == null || to < from) { reshuffled.add(c.hero); continue; }
        if (from === 0 || to === from) continue;
        byHero.set(c.hero, [...(byHero.get(c.hero) ?? []), `${c.what} ${c.from} → ${c.to}`]);
      }
      for (const h of reshuffled) byHero.delete(h);
      if (reshuffled.size)
        out.push({ date, since, kind: "lineup", parts: ["Arena lineup or gear rearranged"], details: [[...reshuffled].join(", ")] });
      for (const [hero, details] of byHero) out.push({ date, since, kind: "hero", parts: [`${hero} upgraded`], details });
    }
  }

  // City moves seen by the 6-hourly position lookups (any player, not only tracked members).
  const { rows: moves } = await (await db()).query<{ at: Date; prev_at: Date | null; from_x: number; from_y: number; to_x: number; to_y: number }>(
    "SELECT at, prev_at, from_x, from_y, to_x, to_y FROM roster.city_moves WHERE uid = $1 ORDER BY at", [uid]);
  for (const mv of moves)
    out.push({ date: dayKey(mv.at.toISOString()), since: mv.prev_at ? dayKey(mv.prev_at.toISOString()) : null, kind: "city",
      parts: [`Moved city to X ${mv.to_x}, Y ${mv.to_y}`], details: [`was X ${mv.from_x}, Y ${mv.from_y}`] });

  // Newest first; within a day, alliance moves before the rest.
  const order: TimelineKind[] = ["moved", "joined", "left", "seen", "promoted", "demoted", "name", "tc", "city", "vip", "hero", "lineup"];
  // Collapse same-day duplicates (a profile capture and a roster can both see the same day).
  const seen = new Set<string>();
  return out
    .filter((e) => { const k = `${e.date}|${e.kind}|${JSON.stringify(e.parts)}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((x, y) => y.date.localeCompare(x.date) || order.indexOf(x.kind) - order.indexOf(y.kind));
}
