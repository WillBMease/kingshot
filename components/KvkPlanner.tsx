"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronDown, LoaderCircle, Plus, Trash2, WandSparkles } from "lucide-react";
import { savePlan, type SaveResult } from "@/app/kvk/plan/actions";
import { fmt, when } from "@/lib/format";
import {
  emptyPlan, fill, JOBS, MAX_NOTE, MAX_SIZE, MAX_TEAMS, marchText, parseMarch, place, planText, reserve, setLeader,
  type Job, type Plan, type PlanMember, type Team,
} from "@/lib/kvkPlan";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import { CopyButton } from "./CopyButton";
import { Note, Problem, Section, Subhead } from "./kit";
import { RallyTimer } from "./RallyTimer";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const FIELD = "h-10 w-full rounded-lg border border-input bg-well px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";
const LABEL = "mb-1 block text-[13px] text-muted-foreground";
type Where = number | "reserve" | "out";

/** The officers' KvK plan: starts from a suggestion, everything can be changed, saved for all officers. */
export function KvkPlanner({ tag, members, gone, stored, suggestion }: {
  tag: string; members: PlanMember[]; gone: string[];
  stored: { plan: Plan; version: number; savedAt: string } | null; suggestion: Plan;
}) {
  const [plan, setPlan] = useState<Plan>(stored?.plan ?? suggestion);
  const [saved, setSaved] = useState(stored && { version: stored.version, savedAt: stored.savedAt });
  const [dirty, setDirty] = useState(!stored);
  const [problem, setProblem] = useState<Extract<SaveResult, { error: string }> | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [saving, start] = useTransition();
  const by = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const strongest = useMemo(() => [...members].sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || (b.power ?? 0) - (a.power ?? 0)), [members]);

  // An unsaved suggestion can be left freely; an officer's own changes ask first.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [touched]);

  const edit = (next: Plan) => { setPlan(next); setDirty(true); setTouched(true); };
  const patch = (i: number, t: Partial<Team>) => edit({ ...plan, teams: plan.teams.map((x, j) => (j === i ? { ...x, ...t } : x)) });
  const save = () => start(async () => {
    const sent = plan;
    try {
      const r = await savePlan(sent, saved?.version ?? 0);
      if ("error" in r) return setProblem(r);
      setSaved(r); setProblem(null); setDirty(false); setTouched(false);
    } catch {
      setProblem({ error: "Saving failed. Check your connection, then try again." });
    }
  });

  const free = reserve(plan, members), out = plan.out.flatMap((u) => by.get(u) ?? []);
  const room = plan.teams.some((t) => t.leader == null || t.joiners.length < plan.size) && free.length > 0;
  const name = (i: number) => { const u = plan.teams[i].leader; return u != null ? by.get(u)?.name ?? "?" : "no leader"; };
  const options = <>
    {plan.teams.map((t, i) => <option key={i} value={i}>Rally {i + 1}</option>)}
    <option value="reserve">Reserve</option>
    <option value="out">Can&apos;t make it</option>
  </>;
  const row = (m: PlanMember, at: Where, job?: Job) => (
    <Row key={m.uid} m={m} at={at} job={job} options={options} onMove={(to) => edit(place(plan, m.uid, to))} />
  );
  const attacks = plan.teams.flatMap((t, i) => (t.job === "attack" && t.leader != null ? [{ team: i, leader: name(i), march: t.march }] : []));

  return (
    <fieldset disabled={saving} className="min-w-0">
      <Note>Only signed-in officers can see this page. {saved
        ? <>Last saved {when(saved.savedAt)}.</>
        : <><strong>This is a suggestion</strong>, not saved yet: the strongest members lead and everyone else is split so the rallies are even.</>}{" "}
        The score combines power, troops, hero gear, exclusive gear, governor gear and charms: 50 is our middle member, 100 the average of our ten strongest.</Note>
      {gone.length > 0 && <Problem><strong>{gone.join(", ")} left the alliance</strong> since this was saved and {gone.length === 1 ? "is" : "are"} no longer in the plan. Fill the empty places, then save.</Problem>}

      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="w-36"><span className={LABEL}>Joiners per rally</span>
          <select className={FIELD} value={plan.size} onChange={(e) => edit({ ...plan, size: Number(e.target.value) })}>
            {Array.from({ length: MAX_SIZE }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}
          </select></label>
        <Button type="button" variant="outline" className="h-10 px-4" disabled={!room} onClick={() => edit(fill(plan, members))}><WandSparkles />Fill empty places</Button>
        {confirm ? (
          <>
            <Button type="button" variant="destructive" className="h-10" onClick={() => {
              setConfirm(false);
              edit(fill({ ...plan, teams: plan.teams.length ? plan.teams.map((t) => ({ job: t.job, leader: null, march: null, joiners: [] })) : emptyPlan().teams }, members));
            }}>Replace all rallies</Button>
            <Button type="button" variant="ghost" className="h-10" onClick={() => setConfirm(false)}>Keep them</Button>
          </>
        ) : <Button type="button" variant="ghost" className="h-10 text-muted-foreground" onClick={() => setConfirm(true)}>Suggest from scratch</Button>}
      </div>

      <div className="grid gap-x-4 md:grid-cols-2">
        {plan.teams.map((t, i) => (
          <Section key={i} flush className="self-start" title={`Rally ${i + 1} · ${name(i)}`}
            action={<CopyButton text={planText(plan, members, tag, i)} />}>
            <div className="grid grid-cols-2 gap-3 px-(--card-spacing) pb-3">
              <label className="col-span-2"><span className={LABEL}>Leader</span>
                <select className={FIELD} value={t.leader ?? ""} onChange={(e) => edit(setLeader(plan, i, Number(e.target.value)))}>
                  <option value="" disabled>Choose a leader</option>
                  {strongest.map((m) => <option key={m.uid} value={m.uid}>{m.name} · {m.score ?? "–"} · {fmt(m.power)}</option>)}
                </select></label>
              <label><span className={LABEL}>Job</span>
                <select className={FIELD} value={t.job} onChange={(e) => patch(i, { job: e.target.value as Job })}>
                  {Object.entries(JOBS).map(([k, j]) => <option key={k} value={k}>{j.label}</option>)}
                </select></label>
              <March key={`${t.leader}-${t.march}`} value={t.march} disabled={t.leader == null} onChange={(march) => patch(i, { march })} />
              {t.leader != null && <LeaderFacts m={by.get(t.leader)} />}
              <p className="col-span-2 text-xs text-muted-foreground">First hero: {JOBS[t.job].heroes.join(", ")}. Troops: {JOBS[t.job].troops}.</p>
            </div>
            <Fold members={t.joiners.flatMap((u) => by.get(u) ?? [])} empty="No joiners yet." row={(m) => row(m, i, t.job)} />
            <div className="flex items-center justify-between border-t px-(--card-spacing) py-1.5 text-[13px]">
              <span className={cn("text-muted-foreground", t.joiners.length > plan.size && "text-warn")}>{t.joiners.length} of {plan.size} joiners</span>
              {plan.teams.length > 1 && <Button type="button" variant="ghost" size="sm" className="text-muted-foreground"
                onClick={() => edit({ ...plan, teams: plan.teams.filter((_, j) => j !== i) })}><Trash2 />Remove rally</Button>}
            </div>
          </Section>
        ))}
      </div>
      {plan.teams.length < MAX_TEAMS && (
        <Button type="button" variant="outline" className="mb-4 h-10 px-4"
          onClick={() => edit({ ...plan, teams: [...plan.teams, { job: "turret", leader: null, march: null, joiners: [] }] })}><Plus />Add a rally</Button>
      )}

      <Section flush title={`Reserve · ${free.length}`} description="Not in a rally: they fill any rally with room.">
        <Fold members={free} empty="Everyone is in a rally." row={(m) => row(m, "reserve")} className="md:grid md:grid-cols-2 md:gap-x-4" />
        {out.length > 0 && <>
          <Subhead className="border-t px-(--card-spacing) pt-4">Can&apos;t make it · {out.length}</Subhead>
          <ul className="divide-y">{out.map((m) => row(m, "out"))}</ul>
        </>}
      </Section>

      <Section title="Note for everyone">
        <textarea aria-label="Note for everyone" className={cn(FIELD, "h-24 py-2")} maxLength={MAX_NOTE} value={plan.note}
          placeholder="Added to the end of the copied message, e.g. when to be online." onChange={(e) => edit({ ...plan, note: e.target.value })} />
      </Section>

      {attacks.length > 0 && <RallyTimer key={attacks.map((a) => `${a.team}:${a.march}`).join()} rallies={attacks} />}

      {problem && (
        <Problem><strong>{problem.error}</strong>{" "}
          {problem.signIn && <Link className="underline" target="_blank" href={`/login?next=${encodeURIComponent("/kvk/plan")}`}>Sign in (new tab)</Link>}
          {problem.stale && <>Copy the plan if you want to keep yours, then <button type="button" className="underline" onClick={() => window.location.reload()}>load theirs</button>.</>}</Problem>
      )}
      <div className="sticky bottom-0 z-20 -mx-3 mb-4 flex flex-wrap items-center gap-2 border-t bg-background/95 px-3 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border sm:px-4">
        <Button type="button" className="h-10 px-4" disabled={!dirty || saving} onClick={save}>
          {saving ? <LoaderCircle className="animate-spin" /> : <Check />}{dirty ? "Save plan" : "Saved"}
        </Button>
        <CopyButton text={planText(plan, members, tag)} label="Copy whole plan" className="h-10 px-4 text-sm" />
        {touched && <span className="text-[13px] text-warn">Unsaved changes</span>}
      </div>
    </fieldset>
  );
}

/** A list of members, folded to their names on phones so all rallies fit in a few screens. */
function Fold({ members, empty, row, className }: { members: PlanMember[]; empty: string; row: (m: PlanMember) => React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!members.length) return <p className="border-t px-(--card-spacing) py-4 text-[13px] text-muted-foreground">{empty}</p>;
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex min-h-12 w-full items-center gap-3 border-t px-(--card-spacing) py-2.5 text-left text-[13px] md:hidden">
        <span className={cn("min-w-0 flex-1 text-muted-foreground", !open && "line-clamp-2")}>{open ? "Move people with the menu next to their name." : members.map((m) => m.name).join(", ")}</span>
        <span className="flex flex-none items-center gap-1 font-medium">{open ? "Close" : "Edit"}<ChevronDown className={cn("size-4", open && "rotate-180")} /></span>
      </button>
      <ul className={cn("divide-y border-t", !open && "max-md:hidden", className)}>{members.map(row)}</ul>
    </>
  );
}

function LeaderFacts({ m }: { m?: PlanMember }) {
  if (!m) return null;
  const facts = [`Score ${m.score ?? "–"}`, `${fmt(m.power)} power`, m.troop !== "–" && `${m.troop} troops`,
    m.killsRank && `#${m.killsRank} in kills`, m.bear != null && `Bear Trap ${fmt(m.bear)}`].filter(Boolean);
  return <p className="col-span-2 text-[13px]">{facts.join(" · ")}</p>;
}

function Row({ m, at, job, options, onMove }: { m: PlanMember; at: Where; job?: Job; options: React.ReactNode; onMove: (to: Where) => void }) {
  const hero = job && JOBS[job].heroes.find((h) => m.heroes.includes(h));
  return (
    <li className="flex min-h-12 items-center gap-2.5 px-(--card-spacing) py-1.5">
      <span className="w-6 flex-none text-right font-mono text-[13px] text-muted-foreground tabular-nums" title="Score">{m.score ?? "–"}</span>
      <Avatar src={m.avatar} name={m.name} size={28} />
      <span className="min-w-0 flex-1">
        <Link href={`/member/${m.uid}`} target="_blank" className="block truncate text-sm font-medium hover:underline hover:underline-offset-2">{m.name}</Link>
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          {fmt(m.power)} · {m.troop}{hero && <Badge variant="good" className="h-4 px-1.5 text-[10px]" title={`${hero} is in their arena lineup`}>{hero}</Badge>}
        </span>
      </span>
      <select aria-label={`Move ${m.name}`} value={at} className="h-9 w-24 flex-none rounded-lg border border-input bg-well px-1.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-32 md:text-[13px]"
        onChange={(e) => onMove(/^\d+$/.test(e.target.value) ? Number(e.target.value) : e.target.value as Where)}>
        {options}
      </select>
    </li>
  );
}

function March({ value, disabled, onChange }: { value: number | null; disabled: boolean; onChange: (n: number | null) => void }) {
  const [draft, setDraft] = useState(value != null ? marchText(value) : "");
  const bad = draft.trim() !== "" && Number.isNaN(parseMarch(draft));
  return (
    <label><span className={LABEL}>March time</span>
      <Input className="h-10 bg-well font-mono" placeholder="1:12" value={draft} disabled={disabled} aria-invalid={bad || undefined}
        title="The leader's travel time to the target, shown on the game's Attack button" onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { const n = parseMarch(draft), next = Number.isNaN(n) ? null : n; if (!bad && next !== value) onChange(next); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      {bad && <span className="mt-1 block text-xs text-warn">Use minutes:seconds</span>}
    </label>
  );
}
