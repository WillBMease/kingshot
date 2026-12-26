"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Check, ImagePlus, LoaderCircle, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { deleteRun, saveRun, type SaveProblem } from "@/app/[tag]/bear/upload/actions";
import { guesses, matchNames, type Candidate } from "@/lib/bearMatch";
import { mergeShots, runDay, type Shot } from "@/lib/bearRead";
import { BEAR_HOURS } from "@/lib/config";
import { shortDay } from "@/lib/days";
import { cn } from "@/lib/utils";
import { Problem, Section } from "./kit";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

type Trap = 1 | 2;
type Member = { uid: number; name: string; here: boolean };
/** `top`: the best damage, which tells two runs apart. */
type Run = { id: number; runOn: string; trap: Trap; players: number; top: number | null };
export type StoredRow = { rank: number; name: string; damage: number; uid: number | null; by: string | null; read_as: string | null };
/** What the officer changed on a row. `uid: null` means "not a member, keep the name". */
type Edit = { uid?: number | null; damage?: number; ok?: boolean };

const FIELD = "h-10 w-full rounded-lg border border-input bg-well px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";
const LABEL = "mb-1 block text-[13px] text-muted-foreground";
const num = (n: number) => n.toLocaleString("en-US");
const toNumber = (s: string) => { const d = s.replace(/[^\d]/g, ""); return d ? Number(d) : NaN; };
const ranks = (g: { from: number; to: number }) => (g.from === g.to ? `rank ${g.from}` : `ranks ${g.from}–${g.to}`);

/** Add a run from screenshots, or correct a stored one: read, check, save. */
export function BearUpload({ tag, candidates, members, runs, editing }: {
  tag: string; candidates: Candidate[]; members: Member[]; runs: Run[];
  editing: { id: number; runOn: string; trap: Trap; rows: StoredRow[] } | null;
}) {
  const [shots, setShots] = useState<Shot[]>(() => editing
    ? [{ trap: editing.trap, rows: editing.rows.map((r) => ({ name: r.read_as ?? r.name, damage: r.damage, rank: r.rank, box: { x0: 0, y0: 0, x1: 0, y1: 0 } })) }] : []);
  const [edits, setEdits] = useState<Record<string, Edit>>(() => {
    if (!editing) return {};
    const board = mergeShots([{ trap: null, rows: editing.rows.map((r) => ({ ...r, box: { x0: 0, y0: 0, x1: 0, y1: 0 } })) }]);
    return Object.fromEntries(board.rows.map((b) => {
      const r = editing.rows.find((x) => x.rank === b.rank);
      return [b.key, { uid: r?.uid ?? undefined, ok: r?.uid != null }];
    }));
  });
  const [removed, setRemoved] = useState<number[]>([]);
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [readError, setReadError] = useState(false);
  const [trap, setTrap] = useState<Trap | null>(editing?.trap ?? null);
  const [runOn, setRunOn] = useState(editing?.runOn ?? "");
  const [dateTouched, setDateTouched] = useState(!!editing);
  const [takenAt, setTakenAt] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, start] = useTransition();
  const picker = useRef<HTMLInputElement>(null);

  const nameOf = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const board = useMemo(
    () => mergeShots(shots.map((s) => ({ ...s, rows: s.rows.filter((r) => !removed.includes(r.damage)) }))),
    [shots, removed]);
  const matched = useMemo(() => {
    const m = matchNames(board.rows.map((r) => r.name), candidates);
    return new Map(board.rows.map((r, i) => [r.key, m[i]]));
  }, [board, candidates]);

  const rows = board.rows.map((r) => {
    const e = edits[r.key] ?? {}, auto = matched.get(r.key) ?? null;
    const uid = e.uid !== undefined ? e.uid : auto?.uid ?? null;
    return { ...r, damage: e.damage ?? r.damage, uid, by: e.uid !== undefined ? (e.uid == null ? null : "manual") : auto?.by ?? null, settled: e.ok === true };
  });
  const count = new Map<number, number>();
  for (const r of rows) if (r.uid != null) count.set(r.uid, (count.get(r.uid) ?? 0) + 1);
  // What's worth a second look, most serious first.
  const issue = (i: number): string | null => {
    const r = rows[i];
    if (r.uid != null && count.get(r.uid)! > 1) return "On the list twice";
    if (i > 0 && r.damage > rows[i - 1].damage) return "More damage than the rank above";
    if (r.settled) return null;
    if (r.uid == null) return "Who is this?";
    if (r.by === "fuzzy") return "Is this the right player?";
    return null;
  };
  const issues = rows.map((_, i) => issue(i));
  const toCheck = issues.filter(Boolean).length;
  const twice = [...count.values()].some((n) => n > 1);
  const taken = new Set(count.keys());
  const clash = runs.find((r) => r.runOn === runOn && r.trap === trap && r.id !== editing?.id);
  const same = runs.find((r) => r.top != null && r.top === rows[0]?.damage && r.id !== editing?.id && r.id !== clash?.id);
  const blocked = !trap ? "Pick the trap." : !runOn ? "Pick the date." : twice ? "Someone is on the list twice." : null;

  const patch = (key: string, e: Edit) => setEdits((all) => ({ ...all, [key]: { ...all[key], ...e } }));

  function pickTrap(t: Trap, at = takenAt) {
    setTrap(t);
    if (!dateTouched) setRunOn(runDay(at || Date.now(), BEAR_HOURS[t]));
  }

  async function read(list: FileList | null) {
    const files = [...(list ?? [])];
    if (picker.current) picker.current.value = "";
    if (!files.length) return;
    setProblem(null); setReadError(false); setFailed([]);
    setProgress({ done: 0, of: files.length });
    try {
      const { readScreenshots } = await import("@/lib/bearOcr");
      const got = await readScreenshots(files, tag, (done) => setProgress({ done, of: files.length }));
      const all = [...shots, ...got.shots];
      setShots(all);
      setFailed(got.failed);
      const at = Math.max(takenAt, got.takenAt);
      setTakenAt(at);
      const seen = mergeShots(all).trap;
      if (trap == null && seen) pickTrap(seen, at);
      else if (trap != null) pickTrap(trap, at);
    } catch {
      setReadError(true);
    } finally {
      setProgress(null);
    }
  }

  const run = (work: () => Promise<SaveProblem>) => start(async () => {
    try { setProblem(await work()); } catch (err) {
      unstable_rethrow(err); // a success redirects
      setProblem({ error: "Saving failed. Check your connection, then try again." });
    }
  });
  const save = () => run(() => saveRun({
    tag, runOn, trap: trap!, runId: editing?.id ?? null, replace: !!clash,
    rows: rows.map(({ rank, name, damage, uid, by }) => ({ rank, name, damage, uid, by })),
  }));

  const pick = (label: string, variant: "default" | "outline" = "default") => (
    <Button type="button" variant={variant} className="h-10 px-4" disabled={!!progress || saving} onClick={() => picker.current?.click()}>
      {progress ? <LoaderCircle className="animate-spin" /> : <ImagePlus />}
      {progress ? `Reading ${progress.done + 1} of ${progress.of}` : label}
    </Button>
  );

  return (
    <>
      <input ref={picker} type="file" accept="image/*" multiple className="hidden" aria-label="Screenshots" onChange={(e) => read(e.target.files)} />

      {readError && <Problem><strong>The screenshot reader didn&apos;t load.</strong> Check your connection, then choose the screenshots again.</Problem>}
      {failed.length > 0 && (
        <Problem><strong>No damage ranking found in {failed.length === 1 ? failed[0] : `${failed.length} pictures`}.</strong>{" "}
          Use screenshots of the Damage Ranking tab.</Problem>
      )}

      {rows.length === 0 ? (
        <Section title="Choose your screenshots"
          description="Open the trap's Damage Ranking in the game, then scroll down taking a screenshot of each page. Pick them all at once, in any order; overlaps are fine.">
          {pick("Choose screenshots")}
          <p className="mt-3 text-[13px] text-muted-foreground">They&apos;re read on your device and never uploaded. Only the names and numbers you save are stored.</p>
        </Section>
      ) : (
        <>
          <Section title="Which run?">
            <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
              <div>
                <span className={LABEL} id="trap-label">Trap</span>
                <ToggleGroup type="single" variant="outline" spacing={0} aria-labelledby="trap-label" className="w-full"
                  value={trap ? String(trap) : ""} onValueChange={(v) => v && pickTrap(Number(v) as Trap)}>
                  {[1, 2].map((t) => <ToggleGroupItem key={t} value={String(t)} className="h-10 flex-1">Trap {t}</ToggleGroupItem>)}
                </ToggleGroup>
              </div>
              <div>
                <label className={LABEL} htmlFor="run-on">Date (UTC game day)</label>
                <input id="run-on" type="date" className={FIELD} value={runOn} max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => { setRunOn(e.target.value); setDateTouched(true); }} />
              </div>
            </div>
            {board.trap && trap && board.trap !== trap && <p className="mt-3 text-[13px] text-warn">The screenshots say Trap {board.trap}.</p>}
            {clash && <p className="mt-3 text-[13px] text-warn">This run is already stored with {clash.players} players. Saving replaces it.</p>}
            {same && <p className="mt-3 text-[13px] text-warn">These look like the Trap {same.trap} run already stored for {shortDay(same.runOn)}. Check the date.</p>}
          </Section>

          {board.missing.length > 0 && (
            <Problem><strong>Missing {board.missing.map(ranks).join(", ")}.</strong> Add the screenshot that shows them, or save without.</Problem>
          )}

          <Section flush title={`${rows.length} players`}
            description={<>{toCheck
              ? <button type="button" className="font-medium text-warn underline underline-offset-4"
                  onClick={() => document.getElementById(`bear-row-${issues.findIndex(Boolean)}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}>{toCheck} to check</button>
              : "Every row was read and matched."}{toCheck ? "." : ""}{" "}
              The list ends at rank {rows.at(-1)!.rank}. If the game shows more, add those screenshots.</>}>
            <ul className="divide-y border-t">
              {rows.map((r, i) => (
                <Row key={r.key} id={`bear-row-${i}`} row={r} issue={issues[i]} open={open === r.key || issues[i] != null}
                  member={r.uid != null ? nameOf.get(r.uid) : undefined} members={members} taken={taken}
                  tips={issues[i] && r.uid == null ? guesses(r.name, candidates, taken).map((u) => nameOf.get(u)!) : []}
                  onOpen={() => setOpen(open === r.key ? null : r.key)}
                  onEdit={(e) => patch(r.key, e)}
                  onRemove={() => setRemoved((x) => [...x, board.rows[i].damage])} />
              ))}
            </ul>
            <AddRow members={members} taken={taken} onAdd={(m, damage) => {
              const next: Shot = { trap: null, rows: [{ name: m.name, damage, rank: null, box: { x0: 0, y0: 0, x1: 0, y1: 0 } }] };
              setRemoved((x) => x.filter((d) => d !== damage));
              setShots((s) => [...s, next]);
            }} />
          </Section>

          {problem && (
            <Problem><strong>{problem.error}</strong>{" "}
              {problem.signIn && <Link className="underline" target="_blank" href={`/login?next=${encodeURIComponent(`/${tag}/bear/upload`)}`}>Sign in (new tab)</Link>}</Problem>
          )}
          <div className="sticky bottom-0 z-20 -mx-3 flex flex-wrap items-center gap-2 border-t bg-background/95 px-3 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border sm:px-4">
            <Button type="button" className="h-10 px-4" disabled={!!blocked || saving || !!progress} onClick={save}>
              {saving ? <LoaderCircle className="animate-spin" /> : <Check />}
              {clash ? "Replace stored run" : editing ? "Save changes" : `Save ${rows.length} players`}
            </Button>
            {pick("Add screenshots", "outline")}
            {blocked && <span className="text-[13px] text-warn">{blocked}</span>}
          </div>
        </>
      )}

      {editing && (
        <div className="mt-6 flex flex-wrap items-center gap-2 text-[13px]">
          {confirmDelete ? (
            <>
              <span>Delete this run and its {editing.rows.length} rows for good?</span>
              <Button type="button" variant="destructive" disabled={saving} onClick={() => run(() => deleteRun(tag, editing.id))}>Delete run</Button>
              <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>Keep it</Button>
            </>
          ) : <Button type="button" variant="ghost" className="text-muted-foreground" onClick={() => setConfirmDelete(true)}><Trash2 />Delete this run</Button>}
        </div>
      )}
    </>
  );
}

type RowData = { rank: number; name: string; damage: number; crop?: string; uid: number | null };

function Row({ id, row, issue, open, member, members, taken, tips, onOpen, onEdit, onRemove }: {
  id: string; row: RowData; issue: string | null; open: boolean; member?: Member; members: Member[]; taken: Set<number>; tips: Member[];
  onOpen: () => void; onEdit: (e: Edit) => void; onRemove: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = draft == null ? NaN : toNumber(draft);
    if (Number.isSafeInteger(n)) onEdit({ damage: n });
    setDraft(null);
  };
  return (
    <li id={id} className={cn("px-4 py-2", open && "bg-well/50 py-3")}>
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-h-8 w-full items-center gap-3 text-left text-sm">
        <span className="w-6 flex-none text-right font-mono text-muted-foreground tabular-nums">{row.rank}</span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate font-medium", !member && "text-muted-foreground")}>{member?.name ?? (row.name || "No name read")}</span>
          {member && !member.here && <span className="block text-xs text-muted-foreground">Not in the alliance now</span>}
        </span>
        <span className="flex-none font-mono tabular-nums">{num(row.damage)}</span>
        <Pencil className="size-3.5 flex-none text-muted-foreground" aria-hidden />
      </button>
      {open && (
        <div className="mt-2 space-y-3 sm:ml-9 sm:max-w-md">
          {issue && <Badge variant="warn"><TriangleAlert />{issue}</Badge>}
          {/* eslint-disable-next-line @next/next/no-img-element -- a piece of the officer's own screenshot, made in the browser */}
          {row.crop && <img src={row.crop} alt={`Screenshot of rank ${row.rank}`} className="max-h-20 max-w-full rounded-md" />}
          {tips.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tips.map((m) => <Button key={m.uid} type="button" variant="outline" className="h-9" onClick={() => onEdit({ uid: m.uid, ok: true })}>{m.name}</Button>)}
            </div>
          )}
          <label className="block"><span className={LABEL}>Player</span>
            <MemberSelect members={members} taken={taken} value={row.uid} other={row.name} onChange={(uid) => onEdit({ uid, ok: true })} />
          </label>
          <label className="block"><span className={LABEL}>Damage</span>
            <Input inputMode="numeric" className="h-10 bg-well font-mono" value={draft ?? num(row.damage)}
              onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          </label>
          <div className="flex gap-2">
            {issue === "Is this the right player?" && <Button type="button" className="h-9" onClick={() => onEdit({ ok: true })}><Check />Yes, that&apos;s right</Button>}
            <Button type="button" variant="ghost" className="h-9 text-muted-foreground" onClick={onRemove}><Trash2 />Remove row</Button>
          </div>
        </div>
      )}
    </li>
  );
}

function MemberSelect({ members, taken, value, other, onChange }: {
  members: Member[]; taken: Set<number>; value: number | null; other?: string; onChange: (uid: number | null) => void;
}) {
  const option = (m: Member) => <option key={m.uid} value={m.uid}>{m.name}{taken.has(m.uid) && m.uid !== value ? " (already on the list)" : ""}</option>;
  return (
    <select className={FIELD} value={value ?? ""} onChange={(e) => onChange(e.target.value === "keep" ? null : Number(e.target.value))}>
      <option value="" disabled>Choose a player</option>
      {other && <option value="keep">Not a member: keep “{other}”</option>}
      <optgroup label="In the alliance">{members.filter((m) => m.here).map(option)}</optgroup>
      <optgroup label="Left the alliance">{members.filter((m) => !m.here).map(option)}</optgroup>
    </select>
  );
}

/** For a row the screenshots don't show, or that couldn't be read. */
function AddRow({ members, taken, onAdd }: { members: Member[]; taken: Set<number>; onAdd: (m: Member, damage: number) => void }) {
  const [show, setShow] = useState(false);
  const [uid, setUid] = useState<number | null>(null);
  const [damage, setDamage] = useState("");
  const m = members.find((x) => x.uid === uid), n = toNumber(damage);
  if (!show) return <div className="border-t px-4 py-2"><Button type="button" variant="ghost" className="h-9 text-muted-foreground" onClick={() => setShow(true)}><Plus />Add a row by hand</Button></div>;
  return (
    <div className="space-y-3 border-t px-4 py-3 sm:max-w-md">
      <label className="block"><span className={LABEL}>Player</span><MemberSelect members={members} taken={taken} value={uid} onChange={setUid} /></label>
      <label className="block"><span className={LABEL}>Damage</span><Input inputMode="numeric" className="h-10 bg-well font-mono" value={damage} onChange={(e) => setDamage(e.target.value)} /></label>
      <div className="flex gap-2">
        <Button type="button" className="h-9" disabled={!m || !Number.isSafeInteger(n) || (uid != null && taken.has(uid))}
          onClick={() => { onAdd(m!, n); setShow(false); setUid(null); setDamage(""); }}>Add row</Button>
        <Button type="button" variant="ghost" className="h-9" onClick={() => setShow(false)}>Cancel</Button>
      </div>
    </div>
  );
}
