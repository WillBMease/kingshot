"use client";

// The ⌘K / Ctrl+K (or "/") menu: jump to any page or tab, or find a player or alliance as you type.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock, CornerDownLeft, FileText, Loader2, Search, Shield, Users } from "lucide-react";
import type { QuickAlliance, QuickPlayer, QuickResults } from "@/app/api/search/route";
import { Avatar } from "./Avatar";
import { CommandDialog, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Kbd } from "./ui/command";
import { cn } from "@/lib/utils";

type Page = { href: string; label: string; hint?: string; keywords: string };
type Recent = { href: string; label: string; sub: string; avatar?: string | null; kind: "player" | "alliance" };

const TABS = [
  ["", "Overview"], ["members", "Members"], ["growth", "Growth"], ["activity", "Activity"],
  ["changes", "Changes"], ["readiness", "Readiness"], ["participation", "Participation"], ["bear", "Bear Trap"],
] as const;
const SITE: Page[] = [
  { href: "/kingdom", label: "Kingdom", hint: "Top alliances", keywords: "kingdom alliances standings top" },
  { href: "/map", label: "Map", hint: "Cities, shields and outposts", keywords: "map coordinates cities outposts shield bubble" },
  { href: "/players", label: "Players", hint: "Scout recruits", keywords: "players recruits scouting directory free agents no alliance" },
  { href: "/compare", label: "Compare players", hint: "Side by side", keywords: "compare versus vs side by side recruit" },
  { href: "/moves", label: "Moves", hint: "Joins, leaves and switches", keywords: "moves transfers joins leaves switches" },
  { href: "/calendar", label: "Calendar", keywords: "calendar schedule events" },
  { href: "/events", label: "Events", keywords: "events" },
  { href: "/kvk", label: "KvK", hint: "Kingdom vs Kingdom", keywords: "kvk kingdom vs kingdom war" },
  { href: "/kvk/map", label: "KvK target map", hint: "Who to attack, and where", keywords: "kvk map targets enemy cities attack coordinates opponent" },
  { href: "/search", label: "Find a player", hint: "Full search page", keywords: "search find player" },
];
const RECENT_KEY = "cmdk-recent";

export function CommandMenu({ tags }: { tags: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<QuickResults & { q: string }>({ q: "", players: [], alliances: [] });
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [mod, setMod] = useState("⌘");
  const [sel, setSel] = useState("");

  const pages = useMemo<Page[]>(() => [
    ...tags.flatMap((t) => TABS.map(([path, label]) => ({
      href: path ? `/${t}/${path}` : `/${t}`, label: path ? `[${t}] ${label}` : `[${t}]`,
      hint: path ? undefined : "Alliance overview", keywords: `${t} ${label} alliance`,
    }))),
    ...SITE,
  ], [tags]);

  // Shortcuts: ⌘K / Ctrl+K toggles anywhere; "/" opens when not typing in a field.
  useEffect(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform)) setMod("Ctrl"); // eslint-disable-line react-hooks/set-state-in-effect -- platform is only known on the client
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setOpen((o) => !o); return; }
      const t = e.target as HTMLElement | null;
      const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); setOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")); } catch { setRecent([]); } // eslint-disable-line react-hooks/set-state-in-effect -- read storage when opened
  }, [open]);

  // Type-ahead: wait for a pause, cancel the previous request, keep the last answer until the next lands.
  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        if (r.ok) setRes({ q: term, ...(await r.json() as QuickResults) });
      } catch { /* aborted or offline */ }
      if (!ctl.signal.aborted) setLoading(false);
    }, 160);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [term]);

  const go = useCallback((href: string, remember?: Recent) => {
    setOpen(false);
    setQ("");
    if (remember) {
      const next = [remember, ...recent.filter((r) => r.href !== remember.href)].slice(0, 5);
      setRecent(next);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    }
    router.push(href);
  }, [recent, router]);

  const onOpenChange = (o: boolean) => { setOpen(o); if (!o) setQ(""); };

  const searching = term.length >= 2;
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  const matchedPages = searching
    ? pages.filter((p) => words.every((w) => `${p.label} ${p.keywords}`.toLowerCase().includes(w))).slice(0, 6)
    : [];
  const fresh = res.q === term;
  const players = searching ? res.players : [];
  const alliances = searching ? res.alliances : [];
  const nothing = searching && fresh && !loading && !players.length && !alliances.length && !matchedPages.length;
  // Highlight the best match whenever the list changes, so Enter opens it rather than wherever the highlight was.
  const top = !searching ? (recent[0] ? `recent ${recent[0].href}` : `page /${tags[0]}`)
    : players[0] ? `player ${players[0].uid}` : alliances[0] ? `alliance ${alliances[0].aid}`
    : matchedPages[0] ? `page ${matchedPages[0].href}` : `all ${term}`;
  const [lastTop, setLastTop] = useState(top);
  if (top !== lastTop) { setLastTop(top); setSel(top); }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Search" aria-keyshortcuts="Meta+K Control+K /"
        className="inline-flex h-8 items-center gap-2 rounded-md text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground max-sm:w-8 max-sm:justify-center sm:w-52 sm:border sm:bg-well sm:pr-1.5 sm:pl-2.5">
        <Search className="size-4 flex-none" />
        <span className="hidden flex-1 text-left sm:inline">Search…</span>
        <Kbd className="hidden sm:inline-flex" suppressHydrationWarning>{mod === "⌘" ? "⌘K" : "Ctrl K"}</Kbd>
      </button>

      <CommandDialog open={open} onOpenChange={onOpenChange}>
        <Command shouldFilter={false} loop value={sel} onValueChange={setSel}>
          <CommandInput value={q} onValueChange={setQ} placeholder="Search players, alliances and pages…">
            {loading && searching && <Loader2 className="size-4 flex-none animate-spin text-muted-foreground" />}
            <Kbd className="max-sm:hidden">Esc</Kbd>
          </CommandInput>
          <CommandList>
            {nothing && <CommandEmpty>No player, alliance or page matches “{term}”.</CommandEmpty>}
            {searching && !fresh && !players.length && !alliances.length && !matchedPages.length && (
              <div className="py-8 text-center text-sm text-muted-foreground">Searching…</div>
            )}

            {!searching && recent.length > 0 && (
              <CommandGroup heading="Recent">
                {recent.map((r) => (
                  <CommandItem key={r.href} value={`recent ${r.href}`} onSelect={() => go(r.href, r)}>
                    {r.kind === "player" ? <Avatar src={r.avatar ?? null} name={r.label} size={22} /> : <Clock />}
                    <span className="truncate">{r.label}</span>
                    <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">{r.sub}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {!searching && (
              <>
                <CommandGroup heading="Alliances">
                  {tags.map((t) => (
                    <PageItem key={t} page={{ href: `/${t}`, label: `[${t}]`, hint: "Overview", keywords: "" }} icon={<Shield />} go={go} />
                  ))}
                </CommandGroup>
                <CommandGroup heading="Pages">
                  {SITE.map((p) => <PageItem key={p.href} page={p} go={go} />)}
                </CommandGroup>
              </>
            )}

            {players.length > 0 && (
              <CommandGroup heading="Players">
                {players.map((p) => <PlayerItem key={p.uid} p={p} go={go} />)}
              </CommandGroup>
            )}
            {alliances.length > 0 && (
              <CommandGroup heading="Alliances">
                {alliances.map((a) => <AllianceItem key={a.aid} a={a} go={go} />)}
              </CommandGroup>
            )}
            {matchedPages.length > 0 && (
              <CommandGroup heading="Pages">
                {matchedPages.map((p) => <PageItem key={p.href} page={p} go={go} />)}
              </CommandGroup>
            )}
            {searching && (
              <CommandGroup>
                <CommandItem value={`all ${term}`} onSelect={() => go(`/search?q=${encodeURIComponent(term)}`)}>
                  <Users />
                  <span>All players matching <span className="font-semibold text-foreground">“{term}”</span></span>
                  <ArrowRight className="ml-auto" />
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
          <div className="flex items-center gap-3 border-t px-3.5 py-2 text-[11px] text-muted-foreground max-sm:hidden">
            <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
            <span className="flex items-center gap-1"><Kbd><CornerDownLeft className="size-3" /></Kbd> open</span>
            <span className="ml-auto">Search by name, old name, governor ID or player ID</span>
          </div>
        </Command>
      </CommandDialog>
    </>
  );
}

type Go = (href: string, remember?: Recent) => void;

function PageItem({ page, icon, go }: { page: Page; icon?: React.ReactNode; go: Go }) {
  return (
    <CommandItem value={`page ${page.href}`} onSelect={() => go(page.href)}>
      {icon ?? <FileText />}
      <span className={cn(page.label.startsWith("[") && "font-mono font-semibold")}>{page.label}</span>
      {page.hint && <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">{page.hint}</span>}
    </CommandItem>
  );
}

function PlayerItem({ p, go }: { p: QuickPlayer; go: Go }) {
  const href = `/member/${p.uid}`;
  return (
    <CommandItem value={`player ${p.uid}`} onSelect={() => go(href, { href, label: p.name, sub: p.where, avatar: p.avatar, kind: "player" })}>
      <Avatar src={p.avatar} name={p.name} size={26} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{p.name}</div>
        {p.was && <div className="truncate text-xs text-muted-foreground italic">was {p.was}</div>}
      </div>
      <div className="flex-none text-right text-xs">
        <div className="font-mono text-foreground">{p.power}</div>
        <div className={cn("font-mono", p.tracked ? "font-semibold text-brand" : "text-muted-foreground")}>{p.where}</div>
      </div>
    </CommandItem>
  );
}

function AllianceItem({ a, go }: { a: QuickAlliance; go: Go }) {
  return (
    <CommandItem value={`alliance ${a.aid}`}
      onSelect={() => go(a.href, { href: a.href, label: `[${a.abbr}]`, sub: a.name ?? "", kind: "alliance" })}>
      <Shield className={cn(a.tracked && "text-brand")} />
      <span className={cn("font-mono font-semibold", a.tracked && "text-brand")}>[{a.abbr}]</span>
      <span className="min-w-0 truncate text-muted-foreground">{a.name}</span>
      <span className="ml-auto flex-none pl-2 text-right font-mono text-xs">
        {a.rank != null && <span className="text-muted-foreground">#{a.rank} · </span>}{a.power}
      </span>
    </CommandItem>
  );
}
