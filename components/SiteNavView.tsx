import Link from "next/link";

/** Top bar: tracked alliances, then kingdom-wide views. `path` marks the active link ("" = none). */
export function SiteNavView({ tags, path }: { tags: string[]; path: string }) {
  if (path === "/login") return null;
  const items = [
    ...tags.map((t) => ({ href: `/${t}`, label: `[${t}]`, on: path === `/${t}` || path.startsWith(`/${t}/`) })),
    { href: "/kingdom", label: "Kingdom", on: path.startsWith("/kingdom") },
    { href: "/calendar", label: "Calendar", on: path.startsWith("/calendar") },
    { href: "/events", label: "Events", on: path.startsWith("/events") },
    { href: "/kvk", label: "KvK", on: path.startsWith("/kvk") },
  ];
  return (
    <nav className="sitenav" aria-label="Main">
      <span className="brand">Kingdom #2567</span>
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="navlink" aria-current={i.on ? "page" : undefined}>{i.label}</Link>
      ))}
    </nav>
  );
}
