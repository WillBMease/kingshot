import { connection } from "next/server";
import { getFreshness } from "@/lib/freshness";
import { when } from "@/lib/format";

function ago(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/** Top-bar status: how long ago each kind of data was last refreshed. */
export async function Freshness() {
  await connection();
  const f = await getFreshness();
  if (!f) return null;
  return (
    <div className="freshness" aria-label="Data last refreshed">
      <span className="freshness-label">Refreshed</span>
      {f.sources.map((s) => {
        const state = s.failed ? "bad" : s.stale ? "warn" : s.at ? "ok" : "none";
        const title = [
          s.at ? `${s.label}: last refreshed ${when(s.at)}` : `${s.label}: never refreshed`,
          s.failed && s.failedAt ? `Latest attempt failed ${when(s.failedAt)}: ${s.failed}` : null,
        ].filter(Boolean).join("\n");
        return (
          <span key={s.key} className={`fresh fresh-${state}`} title={title}>
            <i aria-hidden />{s.label} <b>{s.at ? ago(f.now - Date.parse(s.at)) : "never"}</b>
          </span>
        );
      })}
    </div>
  );
}
