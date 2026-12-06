import { connection } from "next/server";
import { getFreshness } from "@/lib/freshness";
import { when } from "@/lib/format";
import { cn } from "@/lib/utils";

function ago(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

const DOT = { ok: "bg-good", warn: "bg-warn", bad: "bg-bad", none: "bg-border" } as const;
const TEXT = { ok: "text-foreground", warn: "text-warn", bad: "text-bad", none: "text-muted-foreground" } as const;

/** Top-bar status: how long ago each kind of data was last refreshed. Exact times on hover/long-press. */
export async function Freshness() {
  await connection();
  const f = await getFreshness();
  if (!f) return null;
  return (
    <div
      aria-label="Data last refreshed"
      className="flex min-w-0 items-center gap-x-3 overflow-x-auto text-xs whitespace-nowrap text-muted-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <span className="text-[10px] tracking-wider uppercase">Refreshed</span>
      {f.sources.map((s) => {
        const state = s.failed ? "bad" : s.stale ? "warn" : s.at ? "ok" : "none";
        const title = [
          s.at ? `${s.label}: last refreshed ${when(s.at)}` : `${s.label}: never refreshed`,
          s.failed && s.failedAt ? `Latest attempt failed ${when(s.failedAt)}: ${s.failed}` : null,
        ].filter(Boolean).join("\n");
        return (
          <span key={s.key} className="inline-flex items-center gap-1.5" title={title}>
            <i aria-hidden className={cn("size-1.5 rounded-full", DOT[state])} />
            {s.label}
            <b className={cn("font-mono font-medium", TEXT[state])}>{s.at ? `${ago(f.now - Date.parse(s.at))} ago` : "never"}</b>
          </span>
        );
      })}
    </div>
  );
}
