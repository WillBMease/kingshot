// Estimates of hidden governor gear and charms from public Mystic Trial progress.
// Molten Fort counts only governor gear stats and Crystal Cave only governor charm stats, so how far a
// player has cleared each tracks those systems closely. We fit a straight line on players who show their
// gear (average gear step vs Molten Fort, average charm level vs Crystal Cave) and read hidden players off it.
import type { GovGearItem, Leaderboard } from "./profile.ts";
import { charmSummary } from "./govGear.ts";

export const MOLTEN_FORT = 25;
export const CRYSTAL_CAVE = 23;

/** Sub-stages cleared: board value 50275 = "28-5" = 275 (stage 28, part 5). */
export function trialProgress(boards: Leaderboard[] | undefined, type: number): number | null {
  const v = boards?.find((b) => b.type === type)?.value;
  return v != null && v > 0 ? v % 10000 : null;
}
export function trialLabel(boards: Leaderboard[] | undefined, type: number): string | null {
  const b = boards?.find((x) => x.type === type);
  return b?.label ?? null;
}

/** Average gear "step": each piece's level is one rung of a single ladder (1 Green … 7 Purple … 15 Gold …). */
export const gearStep = (items: GovGearItem[]) =>
  items.length ? items.reduce((a, i) => a + (i.level ?? 0), 0) / items.length : null;

export type Fit = { a: number; b: number; se: number; r2: number; n: number; minX: number; maxX: number };

export function fitLine(pts: [number, number][]): Fit | null {
  const n = pts.length;
  if (n < 5) return null;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  if (!sxx) return null;
  const b = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx, a = my - b * mx;
  const ss = pts.reduce((s, p) => s + (p[1] - (a + b * p[0])) ** 2, 0);
  const st = pts.reduce((s, p) => s + (p[1] - my) ** 2, 0);
  const xs = pts.map((p) => p[0]);
  return { a, b, se: Math.sqrt(ss / (n - 2)), r2: st ? 1 - ss / st : 0, n, minX: Math.min(...xs), maxX: Math.max(...xs) };
}

export type GovCalibration = {
  gear: Fit | null;
  charm: Fit | null;
  ladder: [number, string][]; // gear step → in-game name, as seen on visible players
};

/** Calibrate from players who show their gear: their trial progress and actual gear/charms. */
export function calibrate(samples: { boards: Leaderboard[] | undefined; items: GovGearItem[] }[]): GovCalibration {
  const gear: [number, number][] = [], charm: [number, number][] = [];
  const ladder = new Map<number, string>();
  const seen = new Map<number, { tier: string; star: number }>();
  for (const s of samples) {
    if (!s.items.length) continue;
    const mf = trialProgress(s.boards, MOLTEN_FORT), cc = trialProgress(s.boards, CRYSTAL_CAVE);
    const step = gearStep(s.items);
    if (mf != null && step != null) gear.push([mf, step]);
    const ch = charmSummary(s.items);
    if (cc != null && ch?.slots) charm.push([cc, ch.avg ?? 0]);
    for (const i of s.items) if (i.level != null && i.tier) seen.set(i.level, { tier: i.tier, star: i.star ?? 0 });
  }
  // Fill steps nobody shows from the pattern: each tier runs 0★ → 3★ on consecutive steps.
  for (const [step, { tier, star }] of seen) {
    for (let k = 0; k <= 3; k++) {
      const at = step - star + k;
      if (at >= 1 && !seen.has(at) && !ladder.has(at) && (k <= star || step === Math.max(...seen.keys()))) ladder.set(at, stepName(tier, k));
    }
  }
  for (const [step, { tier, star }] of seen) ladder.set(step, stepName(tier, star));
  return { gear: fitLine(gear), charm: fitLine(charm), ladder: [...ladder].sort((x, y) => x[0] - y[0]) };
}

const stepName = (tier: string, star: number | null) => (star ? `${tier} ${star}★` : tier);

/** In-game name for an average gear step, e.g. 9.2 → "Purple 2★"; above anything seen → "above Gold 1★". */
export function stepLabel(step: number, ladder: [number, string][]): string {
  if (!ladder.length) return `step ${step.toFixed(1)}`;
  const top = ladder[ladder.length - 1];
  if (step > top[0] + 0.5) return `above ${top[1]}`;
  const r = Math.max(1, Math.round(step));
  const hit = ladder.find(([s]) => s === r) ?? ladder.reduce((best, x) => (Math.abs(x[0] - r) < Math.abs(best[0] - r) ? x : best));
  return hit[1];
}

export type Estimate = {
  value: number; lo: number; hi: number;
  basis: string;          // the trial result it came from, e.g. "Molten Fort 28-5"
  beyond: boolean;        // progress past every calibration player: a rough extrapolation
};
export type GovEstimate = { gear: (Estimate & { label: string; range: string }) | null; charm: Estimate | null; cal: GovCalibration };

const SPREAD = 1.5; // ± standard errors for the likely range (~87% of players)

function predict(f: Fit | null, x: number | null, basis: string | null, floor = 0): Estimate | null {
  if (!f || x == null) return null;
  const v = Math.max(floor, f.a + f.b * x);
  const beyond = x > f.maxX + 0.1 * (f.maxX - f.minX);
  const half = SPREAD * f.se * (beyond ? 1.5 : 1); // widen past the calibrated range
  return { value: v, lo: Math.max(floor, v - half), hi: v + half, basis: basis ?? "", beyond };
}

export function estimateGov(cal: GovCalibration, boards: Leaderboard[] | undefined): GovEstimate {
  const g = predict(cal.gear, trialProgress(boards, MOLTEN_FORT), `Molten Fort ${trialLabel(boards, MOLTEN_FORT) ?? ""}`.trim(), 1);
  const lo = g && stepLabel(g.lo, cal.ladder), hi = g && stepLabel(g.hi, cal.ladder);
  return {
    gear: g ? { ...g, label: stepLabel(g.value, cal.ladder), range: lo === hi ? lo! : `${lo} – ${hi}` } : null,
    charm: predict(cal.charm, trialProgress(boards, CRYSTAL_CAVE), `Crystal Cave ${trialLabel(boards, CRYSTAL_CAVE) ?? ""}`.trim()),
    cal,
  };
}
