"use server";

import { HOME } from "@/lib/config";
import { parsePlan, withoutGone, type Plan } from "@/lib/kvkPlan";
import { getPlanMembers, storePlan } from "@/lib/kvkStore";
import { isOfficer } from "@/lib/officer";

export type SaveResult = { version: number; savedAt: string } | { error: string; signIn?: boolean; stale?: boolean };

/** Save the plan over version `was`. Refuses if another officer saved since that version was loaded. */
export async function savePlan(raw: Plan, was: number): Promise<SaveResult> {
  if (!(await isOfficer())) return { error: "You've been signed out. Sign in again to save.", signIn: true };
  const plan = parsePlan(raw);
  if (!plan || !Number.isInteger(was) || was < 0) return { error: "That plan can't be saved. Reload the page and try again." };
  try {
    const here = new Set((await getPlanMembers(HOME.tag)).map((m) => m.uid));
    const saved = await storePlan(HOME.tag, withoutGone(plan, here).plan, was);
    return saved ?? { error: "Another officer saved this plan while you had it open.", stale: true };
  } catch (err) {
    console.error("KvK plan save failed", err);
    return { error: "Saving failed. Your changes are still here, so try again." };
  }
}
