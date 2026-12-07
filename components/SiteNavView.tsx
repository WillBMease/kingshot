import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Top bar: tracked alliances, then kingdom-wide views. `path` marks the active link ("" = none).
 * On phones the links sit in one row that scrolls sideways, so every page stays one tap away.
 */
export function SiteNavView({ tags, kid, path }: { tags: string[]; kid: number; path: string }) {
  if (path === "/login") return null;
  const items = [
    ...tags.map((t) => ({ href: `/${t}`, label: `[${t}]`, on: path === `/${t}` || path.startsWith(`/${t}/`) })),
    { href: "/kingdom", label: "Kingdom", on: path.startsWith("/kingdom") },
    { href: "/map", label: "Map", on: path.startsWith("/map") },
    { href: "/players", label: "Players", on: path.startsWith("/players") },
    { href: "/moves", label: "Moves", on: path.startsWith("/moves") },
    { href: "/calendar", label: "Calendar", on: path.startsWith("/calendar") },
    { href: "/events", label: "Events", on: path.startsWith("/events") },
    { href: "/kvk", label: "KvK", on: path.startsWith("/kvk") },
  ];
  return (
    <nav className="flex min-w-0 items-center gap-3" aria-label="Main">
      <Link href={`/${tags[0]}`} className="flex-none font-display text-[13px] font-semibold tracking-widest text-muted-foreground hover:text-foreground">
        <span className="hidden sm:inline">Kingdom </span>#{kid}
      </Link>
      {/* fades out at the right edge on narrow screens, hinting that the row scrolls */}
      <div className="-mx-1 flex min-w-0 snap-x gap-1 overflow-x-auto px-1 pr-6 [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] [scrollbar-width:none] lg:pr-1 lg:[mask-image:none] [&::-webkit-scrollbar]:hidden">
        {items.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={i.on ? "page" : undefined}
            className={cn(
              "flex-none snap-start rounded-md px-2.5 py-1.5 text-[13px] font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
              i.on && "bg-info-soft text-foreground",
            )}
          >
            {i.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
