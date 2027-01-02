"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";

const TABS = [["/kvk", "Overview"], ["/kvk/prep", "Prep guide"], ["/kvk/matchup", "Matchup"], ["/kvk/scout", "Scouting"], ["/kvk/map", "Target map"], ["/kvk/battle", "Battle day"]] as const;

export function KvkTabs({ current }: { current: (typeof TABS)[number][0] }) {
  const ref = useRef<HTMLElement>(null);
  // On phones the tabs scroll sideways: bring the open one into view without moving the page.
  useEffect(() => {
    const nav = ref.current, tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && tab) nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
  }, [current]);
  return (
    <nav ref={ref} className="relative -mx-3 -mt-1 mb-5 flex gap-1 overflow-x-auto border-b px-3 [scrollbar-width:none] sm:mx-0 sm:px-0" aria-label="KvK sections">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined}
          className="-mb-px inline-flex h-10 flex-none items-center border-b-2 border-transparent px-3.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:border-brand aria-[current=page]:text-foreground">
          {label}
        </Link>
      ))}
    </nav>
  );
}
