// Hero gear focus: gear XP (enhancement) and forgehammers (mastery) should go into the two pieces that
// matter for each hero's troop type: chest (Armor) and Gloves for infantry, Helmet and Boots for cavalry
// and archers. This audits a lineup for investment sitting in the other two pieces.
import type { GearPiece, Hero } from "./profile.ts";

export const FOCUS: Record<string, readonly [string, string]> = {
  infantry: ["Armor", "Gloves"],
  cavalry: ["Helmet", "Boots"],
  archer: ["Helmet", "Boots"],
};
export const SLOT_NAME: Record<string, string> = { Armor: "Chest", Gloves: "Gloves", Helmet: "Helmet", Boots: "Boots" };

/** A hero's troop type, from its gear (every piece carries it). */
export function heroTroop(h: Hero): string | null {
  const counts = new Map<string, number>();
  for (const g of h.gear) if (g.troop) counts.set(g.troop, (counts.get(g.troop) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function isFocusSlot(h: Hero, slot: string): boolean | null {
  const t = heroTroop(h);
  return t && FOCUS[t] ? FOCUS[t].includes(slot) : null;
}

/** An off piece with more enhancement or mastery than the weaker of the hero's two focus pieces. */
export type GearIssue = {
  hero: string; troop: string;
  off: { slot: string; enh: number; refine: number };
  focus: { slot: string; enh: number; refine: number }; // the weaker focus piece it's ahead of
  enhAhead: number; refineAhead: number;                 // levels it's ahead by (0 if not)
};

export type GearAudit = {
  enhFocus: number | null;     // % of all enhancement levels that sit on focus pieces
  refineFocus: number | null;  // % of all mastery levels on focus pieces
  offEnh: number; offRefine: number; // enhancement / mastery levels on off pieces
  issues: GearIssue[];
};

const lv = (p: GearPiece | undefined) => ({ enh: p?.enh ?? 0, refine: p?.refine ?? 0 });

export function auditHero(h: Hero): { issues: GearIssue[]; focusEnh: number; offEnh: number; focusRefine: number; offRefine: number } | null {
  const troop = heroTroop(h);
  const focusSlots = troop ? FOCUS[troop] : undefined;
  if (!troop || !focusSlots) return null;
  const bySlot = new Map(h.gear.map((g) => [g.slot, g]));
  const focus = focusSlots.map((s) => ({ slot: s, ...lv(bySlot.get(s)) }));
  const off = ["Helmet", "Gloves", "Armor", "Boots"].filter((s) => !focusSlots.includes(s) && bySlot.has(s))
    .map((s) => ({ slot: s, ...lv(bySlot.get(s)) }));
  // Compare against the weaker focus piece: that's where the next levels should be going.
  const weak = [...focus].sort((a, b) => a.enh - b.enh || a.refine - b.refine)[0];
  const issues: GearIssue[] = off
    .map((o) => ({ hero: h.name, troop, off: o, focus: weak,
      enhAhead: Math.max(0, o.enh - weak.enh), refineAhead: Math.max(0, o.refine - weak.refine) }))
    .filter((i) => i.enhAhead > 0 || i.refineAhead > 0);
  const sum = (xs: { enh: number; refine: number }[], k: "enh" | "refine") => xs.reduce((n, x) => n + x[k], 0);
  return { issues, focusEnh: sum(focus, "enh"), offEnh: sum(off, "enh"), focusRefine: sum(focus, "refine"), offRefine: sum(off, "refine") };
}

export function auditLineup(heroes: Hero[]): GearAudit {
  let fe = 0, oe = 0, fr = 0, or = 0;
  const issues: GearIssue[] = [];
  for (const h of heroes) {
    const a = auditHero(h);
    if (!a) continue;
    fe += a.focusEnh; oe += a.offEnh; fr += a.focusRefine; or += a.offRefine;
    issues.push(...a.issues);
  }
  const pct = (f: number, o: number) => (f + o > 0 ? (f / (f + o)) * 100 : null);
  issues.sort((a, b) => b.refineAhead - a.refineAhead || b.enhAhead - a.enhAhead);
  return { enhFocus: pct(fe, oe), refineFocus: pct(fr, or), offEnh: oe, offRefine: or, issues };
}

/** "Helmet +40 M3 is ahead of Gloves +20 M1" */
export function issueText(i: GearIssue): string {
  const p = (x: { slot: string; enh: number; refine: number }) => `${SLOT_NAME[x.slot] ?? x.slot} +${x.enh} M${x.refine}`;
  return `${p(i.off)} is ahead of ${p(i.focus)}`;
}

/** A focus piece to upgrade next, and the levels it needs to pass the hero's off pieces. */
export type Raise = { slot: string; enh: [number, number] | null; refine: [number, number] | null };
export type HeroFix = { troop: string; focus: readonly string[]; off: string[]; raise: Raise[]; ahead: string[] };

/**
 * What to tell a player for one hero: which focus pieces to upgrade, from and to which levels (enough to
 * match the off pieces), and which off pieces are ahead. Null when nothing needs fixing.
 */
export function heroFix(h: Hero): HeroFix | null {
  const troop = heroTroop(h);
  const focus = troop ? FOCUS[troop] : undefined;
  if (!troop || !focus) return null;
  const bySlot = new Map(h.gear.map((g) => [g.slot, g]));
  const off = ["Helmet", "Gloves", "Armor", "Boots"].filter((s) => !focus.includes(s));
  const offLv = off.filter((s) => bySlot.has(s)).map((s) => lv(bySlot.get(s)));
  if (!offLv.length) return null;
  const top = { enh: Math.max(...offLv.map((x) => x.enh)), refine: Math.max(...offLv.map((x) => x.refine)) };
  const raise: Raise[] = focus.map((slot) => {
    const c = lv(bySlot.get(slot));
    return { slot, enh: c.enh < top.enh ? [c.enh, top.enh] as [number, number] : null,
      refine: c.refine < top.refine ? [c.refine, top.refine] as [number, number] : null };
  }).filter((r) => r.enh || r.refine);
  if (!raise.length) return null;
  const ahead = auditHero(h)?.issues.map((i) => i.off.slot) ?? [];
  return { troop, focus, off, raise, ahead };
}

const name = (s: string) => SLOT_NAME[s] ?? s;
const both = (xs: readonly string[]) => xs.map(name).join(" and ");

/** "Boots +7→+38, M0→M3" */
export function raiseText(r: Raise): string {
  const parts = [r.enh && `+${r.enh[0]}→+${r.enh[1]}`, r.refine && `M${r.refine[0]}→M${r.refine[1]}`].filter(Boolean);
  return `${name(r.slot)} ${parts.join(", ")}`;
}

/** One hero's instruction: "Jabel (cavalry): upgrade Boots +7→+38, M0→M3 and Helmet M1→M3; hold Chest and Gloves." */
export function fixText(h: Hero, f: HeroFix): string {
  return `${h.name} (${f.troop}): upgrade ${f.raise.map(raiseText).join(" and ")}; hold ${both(f.off)}.`;
}

/** A message an officer can paste to the player. */
export function fixMessage(heroes: Hero[]): string | null {
  const lines = heroes.flatMap((h) => { const f = heroFix(h); return f ? [`• ${fixText(h, f)}`] : []; });
  if (!lines.length) return null;
  return ["Hero gear tip: put gear XP and forgehammers into each hero's two main pieces (infantry: chest and gloves; cavalry and archers: helmet and boots) until they're ahead of the other two.",
    ...lines].join("\n");
}
