import Link from "next/link";

/** Overview / Participation tabs under an alliance's header. */
export function AllianceTabs({ tag, current }: { tag: string; current: "overview" | "participation" }) {
  const tabs = [
    { key: "overview", href: `/${tag}`, label: "Overview" },
    { key: "participation", href: `/${tag}/participation`, label: "Participation" },
  ] as const;
  return (
    <nav className="tabs" aria-label={`[${tag}] views`}>
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className="tab" aria-current={t.key === current ? "page" : undefined}>{t.label}</Link>
      ))}
    </nav>
  );
}
