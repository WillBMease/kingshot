import Link from "next/link";
import { fmt } from "@/lib/format";

type Summary = { tag: string; label: string; name: string | null; power: number | null; count: number | null };

/**
 * Tabs for the tracked alliances, each with its headline numbers.
 * Phones: compact side-by-side pills (tag, label, power). Wider screens: label, power and member count.
 */
export function AllianceSwitcher({ alliances, current, base }: { alliances: Summary[]; current: string; base?: string }) {
  return (
    <nav className="mb-4 grid grid-cols-2 gap-2 sm:mb-5 sm:flex sm:flex-wrap" aria-label="Tracked alliances">
      {alliances.map((a) => (
        <Link key={a.tag} href={base ? `/${a.tag}/${base}` : `/${a.tag}`} aria-current={a.tag === current ? "page" : undefined}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border bg-card px-3 py-1.5 transition-colors hover:border-muted-foreground aria-[current=page]:border-brand aria-[current=page]:ring-1 aria-[current=page]:ring-brand aria-[current=page]:ring-inset sm:min-w-50 sm:gap-2.5 sm:px-3.5 sm:py-2">
          <span className="font-display text-base font-bold text-brand sm:text-lg">[{a.tag}]</span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[10px] tracking-wider text-muted-foreground uppercase sm:text-xs">{a.label}</span>
            <span className="truncate font-mono text-xs sm:text-[12.5px]">
              {a.power != null ? (
                <>{fmt(a.power)}<span className="hidden sm:inline"> · {a.count} members</span></>
              ) : (
                <span className="text-muted-foreground">no snapshot<span className="hidden sm:inline"> yet</span></span>
              )}
            </span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
