// The alliance's current KvK plan (roster.kvk_plans, one per alliance) and the members it's made from.
// Plans are only shown to officers: the site is public and the other kingdom can read it.
import { cacheLife, cacheTag } from "next/cache";
import { bearTag, getBearTrap } from "./bear.ts";
import { DATA_CACHE } from "./cache.ts";
import { db } from "./db.ts";
import { fightScorer } from "./fightScore.ts";
import { parsePlan, type Plan, type PlanMember } from "./kvkPlan.ts";
import { getReadiness } from "./readiness.ts";
import { getDashboard } from "./stats.ts";

/** Everyone in the alliance now, scored on their latest full profile. New members without one yet go by power. */
export async function getPlanMembers(tag: string): Promise<PlanMember[]> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  cacheTag(bearTag(tag));
  const [d, r, bear] = await Promise.all([getDashboard(tag), getReadiness(tag), getBearTrap(tag)]);
  const profile = new Map((r?.rows ?? []).map((x) => [x.uid, x]));
  const damage = new Map((bear?.players ?? []).map((p) => [p.uid, p.avg]));
  const score = fightScorer(r?.rows ?? []);
  return (d?.members ?? []).map((m) => {
    const p = profile.get(m.uid);
    const s = score(p ?? { power: m.power, troopScore: 0, avgEnh: null, avgExcl: null, govStep: null, charmAvg: null });
    return {
      uid: m.uid, name: m.name, avatar: m.avatar, power: m.power, troop: p?.troop ?? "–",
      score: s != null ? Math.round(s) : null,
      killsRank: p?.killsRank || null, bear: damage.get(m.uid) ?? null, heroes: p?.heroes.map((h) => h.name) ?? [],
    };
  });
}

export type StoredPlan = { plan: Plan; version: number; savedAt: string };

export async function loadPlan(tag: string): Promise<StoredPlan | null> {
  const { rows: [r] } = await (await db()).query<{ plan: unknown; version: number; saved_at: string }>(
    "SELECT plan, version, saved_at FROM roster.kvk_plans WHERE tag = $1", [tag]);
  const plan = r && parsePlan(r.plan);
  return plan ? { plan, version: r.version, savedAt: r.saved_at } : null;
}

/** Save over version `was` (0 = none stored yet). Null if someone else saved in the meantime. */
export async function storePlan(tag: string, plan: Plan, was: number): Promise<{ version: number; savedAt: string } | null> {
  const { rows: [r] } = await (await db()).query<{ version: number; saved_at: string }>(
    `INSERT INTO roster.kvk_plans AS p (tag, plan) SELECT $1, $2::jsonb
       WHERE $3 = 0 OR EXISTS (SELECT 1 FROM roster.kvk_plans WHERE tag = $1)
     ON CONFLICT (tag) DO UPDATE SET plan = excluded.plan, version = p.version + 1, saved_at = now() WHERE p.version = $3
     RETURNING version, saved_at`, [tag, JSON.stringify(plan), was]);
  return r ? { version: r.version, savedAt: r.saved_at } : null;
}
