"use client";
// Type-ahead for picking a player: searches the same index as ⌘K and opens the page the pick leads to.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import type { QuickPlayer, QuickResults } from "@/app/api/search/route";
import { Input } from "./ui/input";
import { Avatar } from "./Avatar";

/** Adds the pick to the comparison's ?ids=. */
export function ComparePicker({ ids, max }: { ids: number[]; max: number }) {
  const full = ids.length >= max;
  return <PlayerPicker to={`/compare?ids=${ids.length ? `${ids.join(",")},` : ""}`} exclude={ids} disabled={full} placeholder={full ? `Up to ${max} players` : "Add a player by name or ID"} label="Add a player to compare" />;
}

/** `to` is the page to open, ending where the picked player's id goes. */
export function PlayerPicker({ to, exclude = [], disabled, placeholder, label }: { to: string; exclude?: number[]; disabled?: boolean; placeholder: string; label: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ q: string; players: QuickPlayer[] }>({ q: "", players: [] });
  const term = q.trim();

  useEffect(() => {
    if (term.length < 2) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        if (r.ok) setRes({ q: term, players: (await r.json() as QuickResults).players });
      } catch { /* aborted or offline */ }
    }, 160);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [term]);

  const hits = term.length >= 2 && res.q === term ? res.players.filter((p) => !exclude.includes(p.uid)) : [];
  const add = (uid: number) => {
    setQ("");
    router.push(`${to}${uid}`, { scroll: false });
  };

  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input value={q} onChange={(e) => setQ(e.target.value)} disabled={disabled} className="pl-8"
        placeholder={placeholder} aria-label={label}
        onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) add(hits[0].uid); if (e.key === "Escape") setQ(""); }} />
      {hits.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-auto rounded-lg border bg-popover p-1 shadow-md" role="listbox">
          {hits.map((p) => (
            <li key={p.uid}>
              <button type="button" onClick={() => add(p.uid)}
                className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
                <Avatar src={p.avatar} name={p.name} size={24} />
                <span className="min-w-0 flex-1 truncate">{p.name}{p.was && <span className="text-muted-foreground"> · was {p.was}</span>}</span>
                <span className="font-mono text-xs text-muted-foreground">{p.where} {p.power}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
