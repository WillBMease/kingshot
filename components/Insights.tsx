import Link from "next/link";
import { ArrowDownRight, ArrowRight, ChevronDown, ArrowUpRight, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Insight } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";

// Tone is carried by a small icon next to the headline (never colour alone), not by boxes or stripes.
const ICON: Record<Insight["tone"], LucideIcon> = { good: ArrowUpRight, warn: TriangleAlert, bad: ArrowDownRight, info: Info };
const TEXT: Record<Insight["tone"], string> = { good: "text-good", warn: "text-warn", bad: "text-bad", info: "text-muted-foreground" };

/**
 * Auto-generated findings, laid out as a quiet editorial grid separated by hairlines. With `base` (the
 * alliance's path) each finding links to the tab that has the full story; with `limit` the rest fold away.
 */
export function Insights({ items, base, limit }: { items: Insight[]; base?: string; limit?: number }) {
  if (!items.length) return null;
  if (limit != null && items.length > limit + 1) {
    return (
      <>
        <Insights items={items.slice(0, limit)} base={base} />
        <details className="group/more">
          <summary className="mt-1 inline-flex cursor-pointer list-none items-center gap-1 py-1 text-[13px] text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            <span className="group-open/more:hidden">{items.length - limit} more findings</span>
            <span className="hidden group-open/more:inline">Show fewer</span>
            <ChevronDown aria-hidden className="size-3.5 group-open/more:rotate-180" />
          </summary>
          <div className="border-t"><Insights items={items.slice(limit)} base={base} /></div>
        </details>
      </>
    );
  }
  return (
    <div className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-3">
      {items.map((it) => {
        const Icon = ICON[it.tone];
        const href = it.link && base != null ? (it.link.startsWith("/") ? it.link : `${base}/${it.link}`) : null;
        return (
          <article key={it.title} className="min-w-0 border-t py-4 first:border-t-0 md:[&:nth-child(-n+2)]:border-t-0 xl:[&:nth-child(-n+3)]:border-t-0">
            <h3 className="flex items-start gap-2 text-sm leading-snug font-semibold">
              <Icon aria-hidden className={cn("mt-0.5 size-4 flex-none", TEXT[it.tone])} strokeWidth={2.25} />
              {it.title}
            </h3>
            {it.detail && <p className="mt-1 pl-6 text-[13px] text-muted-foreground">{it.detail}</p>}
            {it.members && it.members.length > 0 && (
              <>
                <MemberList members={it.members.slice(0, SHOWN)} />
                {it.members.length > SHOWN + 1 ? (
                  // Long lists (a mass rename, a big roster shake-up) start folded so one finding can't
                  // push the rest of the page off the screen.
                  <details className="group">
                    <summary className="mt-1 ml-6 inline-flex cursor-pointer list-none items-center gap-1 py-1 text-xs text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                      <span className="group-open:hidden">{it.members.length - SHOWN} more</span>
                      <span className="hidden group-open:inline">Show fewer</span>
                      <ChevronDown aria-hidden className="size-3.5 group-open:rotate-180" />
                    </summary>
                    <MemberList members={it.members.slice(SHOWN)} className="mt-0" />
                  </details>
                ) : it.members.length > SHOWN && <MemberList members={it.members.slice(SHOWN)} className="mt-0" />}
              </>
            )}
            {href && (
              <Link href={href} className="mt-2 ml-6 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                Details <ArrowRight aria-hidden className="size-3" />
              </Link>
            )}
          </article>
        );
      })}
    </div>
  );
}

const SHOWN = 6;

export function MemberList({ members, className }: { members: NonNullable<Insight["members"]>; className?: string }) {
  return (
    <ul className={cn("mt-2 grid gap-0.5 pl-6 text-[13px]", className)}>
      {members.map((m) => (
        <li key={`${m.uid}-${m.note}`} className="flex items-center gap-2">
          <Link href={`/member/${m.uid}`} className="group flex min-w-0 items-center gap-2 py-0.5">
            <Avatar src={m.avatar} name={m.name} size={20} />
            <span className="truncate group-hover:underline group-hover:underline-offset-2">{m.name}</span>
          </Link>
          <span aria-hidden className="min-w-4 flex-1 translate-y-[3px] border-b border-dotted border-border" />
          {m.note && <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{m.note}</span>}
        </li>
      ))}
    </ul>
  );
}
