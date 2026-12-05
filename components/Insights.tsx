import Link from "next/link";
import type { Insight } from "@/lib/stats";

// Status tone always ships with an icon + text, never color alone.
const ICON: Record<Insight["tone"], string> = { good: "▲", warn: "!", bad: "■", info: "●" };

export function Insights({ items }: { items: Insight[] }) {
  if (!items.length) return null;
  return (
    <div className="insights">
      {items.map((it) => (
        <article key={it.title} className={`insight tone-${it.tone}`}>
          <h3><span className="insight-icon" aria-hidden>{ICON[it.tone]}</span>{it.title}</h3>
          {it.detail && <p>{it.detail}</p>}
          {it.members && it.members.length > 0 && (
            <ul className="insight-members">
              {it.members.map((m) => (
                <li key={`${m.uid}-${m.note}`}>
                  <Link href={`/member/${m.uid}`}>{m.name}</Link>
                  {m.note && <span className="insight-note">{m.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}
