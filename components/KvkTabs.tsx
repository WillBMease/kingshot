import Link from "next/link";

const TABS = [["/kvk", "Overview"], ["/kvk/matchup", "Matchup"], ["/kvk/prep", "Prep guide"]] as const;

export function KvkTabs({ current }: { current: (typeof TABS)[number][0] }) {
  return (
    <nav className="-mx-3 -mt-1 mb-5 flex gap-1 overflow-x-auto border-b px-3 [scrollbar-width:none] sm:mx-0 sm:px-0" aria-label="KvK sections">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined}
          className="-mb-px inline-flex h-10 flex-none items-center border-b-2 border-transparent px-3.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:border-brand aria-[current=page]:text-foreground">
          {label}
        </Link>
      ))}
    </nav>
  );
}
