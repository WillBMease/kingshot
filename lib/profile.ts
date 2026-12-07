// Compact shapes for the full member profiles (heroes, gear, troops, kingdom ranks) and the
// functions that build them from the API. Shared by scripts/ and the app (relative .ts imports).
import { createHash } from "node:crypto";

export type GearPiece = {
  slot: string; name: string; enh: number | null; refine: number | null;
  quality: string | null; label: string | null; red: boolean; troop: string | null;
};
export type Hero = {
  id: number; name: string; level: number | null; stars: number | null; starLabel: string | null;
  position: number | null; icon: string | null; skills: number[];
  excl: { name: string; level: number | null; attrs: string[] } | null;
  gear: GearPiece[];
};
export type GovGearItem = {
  slot: string; name: string; tier: string | null; quality: number | null; star: number | null;
  level: number | null; score: number | null; gems: number[]; icon: string | null;
};
export type TroopType = { tier: number | null; truegold: boolean; tgLevel: number | null };
export type Troops = { infantry: TroopType | null; cavalry: TroopType | null; archer: TroopType | null };
export type Leaderboard = { type: number; name: string; value: number | null; label: string | null; rank: number | null };
export type Ranks = { boards: Leaderboard[] };

/* eslint-disable @typescript-eslint/no-explicit-any -- the API's raw JSON, narrowed field by field below */
const num = (v: any): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: any): string | null => (typeof v === "string" && v ? v : null);

export function compactHeroes(raw: any[] | undefined): Hero[] {
  return (raw ?? []).map((h) => ({
    id: h.id, name: h.name, level: num(h.level), stars: num(h.stars), starLabel: str(h.star_label),
    position: num(h.position), icon: str(h.icon),
    skills: (h.skill_levels ?? []).map((s: any) => num(s.level) ?? 0),
    excl: h.exclusive_gear ? {
      name: h.exclusive_gear.name, level: num(h.exclusive_gear.level ?? h.exclusive_gear_level),
      attrs: (h.exclusive_gear.slg_attr ?? []).map((a: any) => a.label).filter(Boolean),
    } : null,
    gear: (h.gear ?? []).map((g: any) => ({
      slot: g.slot, name: g.name, enh: num(g.enhancement_level), refine: num(g.refine_level),
      quality: str(g.quality_key), label: str(g.quality_label), red: !!g.red, troop: str(g.troop_label),
    })),
  })).sort((a, b) => (a.position ?? 9) - (b.position ?? 9));
}

export function compactGovGear(raw: any): { hidden: boolean; items: GovGearItem[] } {
  if (!raw || raw.hidden) return { hidden: true, items: [] };
  return {
    hidden: false,
    items: (raw.items ?? []).map((i: any) => ({
      slot: i.slot, name: i.name, tier: str(i.tier), quality: num(i.quality), star: num(i.star),
      level: num(i.strength_level), score: num(i.score), gems: (i.gems ?? []).map((g: any) => g.id), icon: str(i.icon),
    })),
  };
}

export function compactTroops(raw: any): Troops | null {
  if (!raw) return null;
  const one = (t: any): TroopType | null =>
    t ? { tier: num(t.tier), truegold: !!t.truegold, tgLevel: num(t.truegold_level) } : null;
  const out = { infantry: one(raw.infantry), cavalry: one(raw.cavalry), archer: one(raw.archer) };
  return out.infantry || out.cavalry || out.archer ? out : null;
}

export function compactRanks(raw: any): Ranks | null {
  if (!raw) return null;
  return {
    boards: (raw.leaderboards ?? []).map((l: any) => ({
      type: l.rank_type, name: l.name, value: num(l.value), label: str(l.value_label), rank: num(l.kingdom_rank),
    })),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** JSON with object keys sorted, so the same value always gives the same text (Postgres jsonb reorders keys). */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

/** Stable short hash of a value (64 bits), used to store each distinct hero, gear set or troop mix once. */
export function hashOf(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex").slice(0, 16);
}

/** Leaderboard ranks as parallel arrays for storage; board names are stored once in roster.board_names. */
export type PackedRanks = { types: number[]; ranks: (number | null)[]; values: (number | null)[]; labels: (string | null)[] | null; names: Map<number, string> };
export function packRanks(r: Ranks | null): PackedRanks | null {
  const boards = (r?.boards ?? []).filter((b) => Number.isInteger(b.type));
  if (!boards.length) return null;
  const labels = boards.map((b) => b.label ?? null);
  return {
    types: boards.map((b) => b.type), ranks: boards.map((b) => (b.rank == null ? null : Math.round(b.rank))),
    values: boards.map((b) => (b.value == null ? null : Math.round(b.value))),
    labels: labels.some((l) => l != null) ? labels : null,
    names: new Map(boards.filter((b) => b.name).map((b) => [b.type, b.name])),
  };
}
export function unpackRanks(row: { board_types: number[] | null; board_ranks: (number | null)[] | null; board_values: (number | string | null)[] | null;
  board_labels: (string | null)[] | null }, names: Map<number, string>): Ranks | null {
  if (!row.board_types?.length) return null;
  return {
    boards: row.board_types.map((type, i) => ({
      type, name: names.get(type) ?? `Board ${type}`, rank: row.board_ranks?.[i] ?? null,
      value: row.board_values?.[i] != null ? Number(row.board_values[i]) : null, // bigint[] arrives as strings
      label: row.board_labels?.[i] ?? null,
    })),
  };
}

/** "T10", "TG3" (Truegold level), or "–". Uses the best of the three troop types. */
export function troopLabel(t: Troops | null): string {
  const best = bestTroop(t);
  if (!best) return "–";
  return best.truegold ? `TG${best.tgLevel ?? ""}` : `T${best.tier ?? "?"}`;
}

/** Sortable score for troop strength: T1–T10 → 1–10, Truegold levels → 10 + level. */
export function troopScore(t: TroopType | null): number {
  if (!t) return 0;
  return t.truegold ? 10 + (t.tgLevel ?? 0) : t.tier ?? 0;
}

export function bestTroop(t: Troops | null): TroopType | null {
  if (!t) return null;
  return [t.infantry, t.cavalry, t.archer].reduce<TroopType | null>(
    (best, x) => (troopScore(x) > troopScore(best) ? x : best), null);
}

/** Gear summary across a hero lineup (normally 5 heroes × 4 pieces). */
export function gearSummary(heroes: Hero[]) {
  const pieces = heroes.flatMap((h) => h.gear);
  const enh = pieces.map((p) => p.enh ?? 0);
  const refine = pieces.map((p) => p.refine ?? 0);
  const excl = heroes.map((h) => h.excl?.level ?? 0);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    pieces: pieces.length,
    red: pieces.filter((p) => p.red).length,
    avgEnh: avg(enh),
    avgRefine: avg(refine),
    avgExcl: avg(excl),
    avgHeroLevel: avg(heroes.map((h) => h.level ?? 0)),
  };
}
