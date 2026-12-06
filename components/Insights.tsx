import Link from "next/link";
import type { Insight } from "@/lib/stats";
import { cn } from "@/lib/utils";

// Status tone always ships with an icon + text, never color alone.
const ICON: Record<Insight["tone"], string> = { good: "▲", warn: "!", bad: "■", info: "●" };
const BORDER: Record<Insight["tone"], string> = { good: "border-l-good", warn: "border-l-warn", bad: "border-l-bad", info: "border-l-info" };
const TEXT: Record<Insight["tone"], string> = { good: "text-good", warn: "text-warn", bad: "text-bad", info: "text-info" };

export function Insights({ items }: { items: Insight[] }) {
  if (!items.length) return null;
  return (
    <div className="grid gap-2.5 sm:gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map((it) => (
        <article key={it.title} className={cn("min-w-0 rounded-lg border border-l-3 bg-well px-3.5 py-3", BORDER[it.tone])}>
          <h3 className="flex items-baseline gap-2 text-sm font-semibold">
            <span className={cn("w-3 flex-none text-[11px]", TEXT[it.tone])} aria-hidden>{ICON[it.tone]}</span>
            {it.title}
          </h3>
          {it.detail && <p className="mt-1 text-[13px] text-muted-foreground">{it.detail}</p>}
          {it.members && it.members.length > 0 && (
            <ul className="mt-2 grid gap-0.5 text-[13px]">
              {it.members.map((m) => (
                <li key={`${m.uid}-${m.note}`} className="flex items-baseline justify-between gap-2.5">
                  <Link href={`/member/${m.uid}`} className="min-w-0 truncate py-0.5 hover:underline hover:underline-offset-2">{m.name}</Link>
                  {m.note && <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{m.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}
