import Link from "next/link";

/** Overview / Participation tabs under an alliance's header (links, underline style). */
export function AllianceTabs({ tag, current }: { tag: string; current: "overview" | "participation" }) {
  const tabs = [
    { key: "overview", href: `/${tag}`, label: "Overview" },
    { key: "participation", href: `/${tag}/participation`, label: "Participation" },
  ] as const;
  return (
    <nav className="-mt-1 mb-4 flex gap-1 border-b" aria-label={`[${tag}] views`}>
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.key === current ? "page" : undefined}
          className="-mb-px inline-flex h-10 items-center border-b-2 border-transparent px-3.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:border-brand aria-[current=page]:text-foreground">
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
