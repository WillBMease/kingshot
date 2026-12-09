// Find any player we've seen, by current or past name, governor id or player id.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Search } from "lucide-react";
import { searchPlayers } from "@/lib/search";
import { CENSUS_TOP, NO_ALLIANCE } from "@/lib/config";
import { fmt, when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Empty, PageHeader, Placeholder, Section } from "@/components/kit";
import { MemberLink } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Search" };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <>
      <PageHeader title="Find a player" sub={<>Anyone seen in [IXO], [FLO] or the top {CENSUS_TOP} alliances, by current or old name, governor ID or player ID.</>} />
      <Suspense fallback={<Placeholder className="h-14" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  await connection();
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  const hits = await searchPlayers(q);
  return (
    <>
      {/* A plain GET form: works before JavaScript loads and keeps the query in the URL to share. */}
      <form action="/search" role="search" className="mb-4 flex gap-2">
        <Input name="q" type="search" defaultValue={q} autoFocus placeholder="Name, old name or ID" aria-label="Player name or ID"
          className="h-10 bg-well text-base sm:text-sm" minLength={2} />
        <Button type="submit" className="h-10"><Search />Search</Button>
      </form>
      {q.length >= 2 && (
        hits.length ? (
          <Section title={`${hits.length}${hits.length === 40 ? "+" : ""} player${hits.length === 1 ? "" : "s"}`} flush>
            <ul className="divide-y">
              {hits.map((h) => (
                <li key={h.uid} className="flex items-center gap-3 px-(--card-spacing) py-2.5">
                  <div className="min-w-0 flex-1">
                    <MemberLink uid={h.uid} name={h.name} avatar={h.avatar} gid={h.matchedName ? undefined : h.gid}
                      sub={h.matchedName ? <span className="font-sans italic">was {h.matchedName}</span> : undefined} />
                  </div>
                  <div className="flex-none text-right">
                    <div className="font-mono text-sm">{fmt(h.power)}</div>
                    <div className="text-xs text-muted-foreground">
                      {h.where === NO_ALLIANCE ? "No alliance" : h.tracked
                        ? <Link href={`/${h.where}`} className="font-mono font-semibold text-brand hover:underline">[{h.where}]</Link>
                        : <Link href={`/kingdom/${h.whereAid}`} className={cn("font-mono font-semibold hover:underline")}>[{h.where}]</Link>}
                      {h.kingdom && <> · <Link href={`/kingdoms/${h.kingdom}`} className="hover:underline">#{h.kingdom}</Link></>}
                      <span className="hidden sm:inline"> · {when(h.seen)}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        ) : <Empty card>No player matches “{q}”.</Empty>
      )}
    </>
  );
}
