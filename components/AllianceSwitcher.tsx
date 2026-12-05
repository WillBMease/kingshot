import Link from "next/link";
import { fmt } from "@/lib/format";

type Summary = { tag: string; label: string; name: string | null; power: number | null; count: number | null };

/** Tabs for the tracked alliances, each with its headline numbers. */
export function AllianceSwitcher({ alliances, current, base }: { alliances: Summary[]; current: string; base?: string }) {
  return (
    <nav className="switcher" aria-label="Tracked alliances">
      {alliances.map((a) => (
        <Link key={a.tag} href={base ? `/${a.tag}/${base}` : `/${a.tag}`} className="switch" aria-current={a.tag === current ? "page" : undefined}>
          <span className="switch-tag">[{a.tag}]</span>
          <span className="switch-meta">
            <span className="switch-label">{a.label}</span>
            <span className="switch-nums">{a.power != null ? `${fmt(a.power)} · ${a.count} members` : "no snapshot yet"}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
