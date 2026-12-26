import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { logout } from "@/app/login/actions";
import { BearUpload, type StoredRow } from "@/components/BearUpload";
import { Empty, PageHeader, Placeholder, Section } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { bearCandidates, latestNames } from "@/lib/bearStore";
import { findAlliance } from "@/lib/config";
import { shortDay } from "@/lib/days";
import { db } from "@/lib/db";
import { isOfficer, officerSetUp } from "@/lib/officer";

export const metadata: Metadata = { title: "Add a Bear Trap run" };

export default function Page({ params, searchParams }: PageProps<"/[tag]/bear/upload">) {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="h-[320px]" /></>}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Body({ params, searchParams }: Pick<PageProps<"/[tag]/bear/upload">, "params" | "searchParams">) {
  await connection();
  const [{ tag: raw }, sp] = await Promise.all([params, searchParams]);
  const alliance = findAlliance(decodeURIComponent(raw));
  if (!alliance) notFound();
  const { tag } = alliance;
  const home = `/${tag}/bear`;
  const back = { href: home, label: `[${tag}] Bear Trap` };
  if (!officerSetUp()) return <><PageHeader title="Add a Bear Trap run" back={back} /><Empty card>Officer sign-in isn&apos;t set up yet.</Empty></>;
  if (!(await isOfficer())) redirect(`/login?next=${encodeURIComponent(`${home}/upload${sp.run ? `?run=${Number(sp.run)}` : ""}`)}`);

  const pool = await db();
  const [candidates, { rows: runs }] = await Promise.all([
    bearCandidates(pool, tag),
    pool.query<{ id: number; run_on: string; trap: 1 | 2; players: number; unmatched: number; top: number | null }>(
      `SELECT r.id, to_char(r.run_on, 'YYYY-MM-DD') AS run_on, r.trap, count(b.rank)::int AS players,
              count(b.rank) FILTER (WHERE b.uid IS NULL)::int AS unmatched, max(b.damage) AS top
       FROM roster.bear_runs r LEFT JOIN roster.bear_rows b ON b.run_id = r.id
       WHERE r.tag = $1 GROUP BY r.id ORDER BY r.run_on DESC, r.trap DESC`, [tag]),
  ]);
  const editing = sp.run ? runs.find((r) => r.id === Number(sp.run)) : undefined;
  if (sp.run && !editing) redirect(`${home}/upload`);
  const rows = editing ? (await pool.query<StoredRow>(
    "SELECT rank, name, damage, uid, matched_by AS by, read_as FROM roster.bear_rows WHERE run_id = $1 ORDER BY rank", [editing.id])).rows : [];
  const here = new Set(candidates.filter((c) => c.current).map((c) => c.uid));
  const members = [...latestNames(candidates)].map(([uid, name]) => ({ uid, name, here: here.has(uid) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

  return (
    <>
      <PageHeader back={back}
        title={editing ? `Correct Trap ${editing.trap} · ${shortDay(editing.run_on)}` : "Add a Bear Trap run"}
        actions={<form action={logout}><Button type="submit" variant="ghost" size="sm">Sign out</Button></form>} />
      <BearUpload key={editing?.id ?? "new"} tag={tag} candidates={candidates} members={members}
        runs={runs.map((r) => ({ id: r.id, runOn: r.run_on, trap: r.trap, players: r.players, top: r.top }))}
        editing={editing ? { id: editing.id, runOn: editing.run_on, trap: editing.trap, rows } : null} />
      {!editing && runs.length > 0 && (
        <Section title="Stored runs" flush>
          <ul className="divide-y">
            {runs.map((r) => (
              <li key={r.id}>
                <Link href={`${home}/upload?run=${r.id}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-well">
                  <span><span className="font-medium">{shortDay(r.run_on)} · Trap {r.trap}</span>
                    <span className="text-muted-foreground"> · {r.players} players</span>
                    {r.unmatched > 0 && <span className="text-warn"> · {r.unmatched} without a member</span>}
                  </span>
                  <span className="text-muted-foreground">Correct ›</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
