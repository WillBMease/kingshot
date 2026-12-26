"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { bearTag } from "@/lib/bear";
import { bearCandidates, latestNames, RunExists, saveBearRun, type BearInput } from "@/lib/bearStore";
import { findAlliance } from "@/lib/config";
import { db } from "@/lib/db";
import { isOfficer } from "@/lib/officer";

export type SaveRequest = {
  tag: string;
  runOn: string;
  trap: number;
  /** The stored run being corrected, if any. */
  runId: number | null;
  /** Overwrite a run already stored for this date and trap. */
  replace: boolean;
  rows: { rank: number; name: string; damage: number; uid: number | null; by: string | null }[];
};
/** Only returned when something went wrong: a success goes to the Bear Trap page. */
export type SaveProblem = { error: string; signIn?: boolean };

const no = (error: string): SaveProblem => ({ error });
const SIGNED_OUT: SaveProblem = { error: "You've been signed out. Sign in again to save.", signIn: true };
const BY = new Set(["current", "former", "fuzzy", "manual"]);

export async function saveRun(req: SaveRequest): Promise<SaveProblem> {
  if (!(await isOfficer())) return SIGNED_OUT;
  const alliance = findAlliance(String(req?.tag));
  if (!alliance) return no("Unknown alliance.");
  const { runOn, trap } = req;
  const day = typeof runOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(runOn) ? Date.parse(`${runOn}T00:00:00Z`) : NaN;
  if (Number.isNaN(day) || new Date(day).toISOString().slice(0, 10) !== runOn) return no("Pick the date of the run.");
  if (day > Date.now()) return no("That date hasn't happened yet.");
  if (trap !== 1 && trap !== 2) return no("Pick Trap 1 or Trap 2.");
  if (!Array.isArray(req.rows) || !req.rows.length || req.rows.length > 200) return no("There are no rows to save.");

  const pool = await db();
  const names = latestNames(await bearCandidates(pool, alliance.tag));
  const rows: BearInput[] = [];
  const ranks = new Set<number>(), uids = new Set<number>();
  for (const r of req.rows) {
    const read = String(r.name ?? "").trim().slice(0, 60);
    const uid = r.uid == null ? null : Number(r.uid);
    if (!Number.isInteger(r.rank) || r.rank < 1 || r.rank > 1000 || ranks.has(r.rank)) return no(`Rank ${r.rank} is not valid.`);
    if (!Number.isSafeInteger(r.damage) || r.damage < 0) return no(`The damage at rank ${r.rank} is not a number.`);
    if (uid != null && !names.has(uid)) return no(`The player at rank ${r.rank} was never in [${alliance.tag}].`);
    if (uid != null && uids.has(uid)) return no(`${names.get(uid)} is on the list twice.`);
    if (uid == null && !read) return no(`Rank ${r.rank} has no name.`);
    ranks.add(r.rank);
    if (uid != null) uids.add(uid);
    rows.push({ rank: r.rank, damage: r.damage, uid, name: uid != null ? names.get(uid)! : read, readAs: read || null, by: uid == null ? null : BY.has(r.by ?? "") ? r.by : "manual" });
  }
  try {
    await saveBearRun(pool, alliance, { runOn, trap, source: "upload page", rows }, { replace: req.replace === true, runId: req.runId == null ? undefined : Number(req.runId) });
  } catch (err) {
    if (err instanceof RunExists) return no("A run is already stored for that trap and date.");
    console.error("Bear Trap save failed", err);
    return no("Saving failed. Your list is still here, so try again.");
  }
  updateTag(bearTag(alliance.tag));
  redirect(`/${alliance.tag}/bear`);
}

export async function deleteRun(tag: string, runId: number): Promise<SaveProblem> {
  if (!(await isOfficer())) return SIGNED_OUT;
  const alliance = findAlliance(String(tag));
  if (!alliance || !Number.isSafeInteger(runId)) return no("That run isn't there any more.");
  await (await db()).query("DELETE FROM roster.bear_runs WHERE id = $1 AND tag = $2", [runId, alliance.tag]);
  updateTag(bearTag(alliance.tag));
  redirect(`/${alliance.tag}/bear`);
}
