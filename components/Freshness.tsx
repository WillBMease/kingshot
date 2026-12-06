import { connection } from "next/server";
import { getFreshness } from "@/lib/freshness";
import { when } from "@/lib/format";
import { FreshnessView, type FreshRow } from "./FreshnessView";

function ago(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

/** Top-bar status: one compact chip (overall state + roster age) that opens a per-source breakdown. */
export async function Freshness() {
  await connection();
  const f = await getFreshness();
  if (!f) return null;
  const rows: FreshRow[] = f.sources.map((s) => ({
    key: s.key, label: s.label, every: s.every,
    state: s.failed ? "bad" : s.stale ? "warn" : s.at ? "ok" : "none",
    ago: s.at ? (ago(f.now - Date.parse(s.at)) === "now" ? "just now" : `${ago(f.now - Date.parse(s.at))} ago`) : "never",
    exact: s.at ? when(s.at) : null,
    failed: s.failed && s.failedAt ? { at: when(s.failedAt), message: s.failed } : null,
  }));
  return <FreshnessView rows={rows} />;
}
