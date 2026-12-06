import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Insight } from "@/lib/stats";
import { cn } from "@/lib/utils";

// Tone is carried by a small icon next to the headline (never colour alone), not by boxes or stripes.
const ICON: Record<Insight["tone"], LucideIcon> = { good: ArrowUpRight, warn: TriangleAlert, bad: ArrowDownRight, info: Info };
const TEXT: Record<Insight["tone"], string> = { good: "text-good", warn: "text-warn", bad: "text-bad", info: "text-muted-foreground" };

/** Auto-generated findings, laid out as a quiet editorial grid separated by hairlines. */
export function Insights({ items }: { items: Insight[] }) {
  if (!items.length) return null;
  return (
    <div className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-3">
      {items.map((it) => {
        const Icon = ICON[it.tone];
        return (
          <article key={it.title} className="min-w-0 border-t py-4 first:border-t-0 md:[&:nth-child(-n+2)]:border-t-0 xl:[&:nth-child(-n+3)]:border-t-0">
            <h3 className="flex items-start gap-2 text-sm leading-snug font-semibold">
              <Icon aria-hidden className={cn("mt-0.5 size-4 flex-none", TEXT[it.tone])} strokeWidth={2.25} />
              {it.title}
            </h3>
            {it.detail && <p className="mt-1 pl-6 text-[13px] text-muted-foreground">{it.detail}</p>}
            {it.members && it.members.length > 0 && (
              <ul className="mt-2 grid gap-0.5 pl-6 text-[13px]">
                {it.members.map((m) => (
                  <li key={`${m.uid}-${m.note}`} className="flex items-baseline gap-2">
                    <Link href={`/member/${m.uid}`} className="min-w-0 truncate py-0.5 hover:underline hover:underline-offset-2">{m.name}</Link>
                    <span aria-hidden className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-border" />
                    {m.note && <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{m.note}</span>}
                  </li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
    </div>
  );
}
