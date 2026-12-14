// Which alliance a page is about: one of ours (by tag, /IXO/…) or another top-100 alliance (/kingdom/123/…).
import { findAlliance, TRACKED_AIDS } from "./config.ts";

export type AllianceRef =
  | { kind: "tracked"; tag: string; aid: number }
  | { kind: "watch"; aid: number };

export type AllianceTab = "overview" | "members" | "growth" | "activity" | "changes" | "readiness" | "participation" | "bear";

/** Path of an alliance's overview page; tabs live under it. */
export const refBase = (r: AllianceRef) => (r.kind === "tracked" ? `/${r.tag}` : `/kingdom/${r.aid}`);

export const tabHref = (r: AllianceRef, tab: AllianceTab) => (tab === "overview" ? refBase(r) : `${refBase(r)}/${tab}`);

/** Resolve route params: `tag` for our alliances, `aid` for the rest. Null if neither is valid. */
export function refFromParams(p: { tag?: string; aid?: string }): AllianceRef | null {
  if (p.tag != null) {
    const a = findAlliance(decodeURIComponent(p.tag));
    return a ? { kind: "tracked", tag: a.tag, aid: a.aid } : null;
  }
  const aid = Number(p.aid);
  if (!Number.isSafeInteger(aid)) return null;
  return TRACKED_AIDS.has(aid) ? null : { kind: "watch", aid };
}
