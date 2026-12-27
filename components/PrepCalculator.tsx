"use client";
// Enter what you've saved up, see what it's worth in preparation points and which day to use it.
import { useId, useState, useSyncExternalStore } from "react";
import { each, PREP_DAYS, PREP_ITEMS, planPoints } from "@/lib/kvkPrep";
import { fmt } from "@/lib/format";
import { Input } from "./ui/input";
import { Button } from "./ui/button";

const KEY = "kvk-prep-items", CHANGED = "kvk-prep-changed";
/** The entries live in this browser only, so they're still there tomorrow. Private windows may refuse to keep them. */
let memory = "{}";
const read = () => { try { return localStorage.getItem(KEY) ?? "{}"; } catch { return memory; } };
const subscribe = (f: () => void) => { window.addEventListener(CHANGED, f); window.addEventListener("storage", f); return () => { window.removeEventListener(CHANGED, f); window.removeEventListener("storage", f); }; };
function save(v: Record<string, string>) {
  memory = JSON.stringify(v);
  try { localStorage.setItem(KEY, memory); } catch { /* kept in memory for this visit */ }
  window.dispatchEvent(new Event(CHANGED));
}
function parse(raw: string): Record<string, string> {
  try { const v: unknown = JSON.parse(raw); return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string")) : {}; } catch { return {}; }
}
const amount = (s: string | undefined) => { const n = Number((s ?? "").replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };

export function PrepCalculator() {
  const id = useId();
  const text = parse(useSyncExternalStore(subscribe, read, () => "{}"));
  const [all, setAll] = useState(false);
  const have = Object.fromEntries(PREP_ITEMS.map((i) => [i.key, amount(text[i.key])]));
  const { total, days } = planPoints(have);
  // The items most members have come first; the rest are one tap away, and anything filled in stays visible.
  const shown = PREP_ITEMS.filter((i) => all || COMMON.has(i.key) || have[i.key] > 0);
  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <div>
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {shown.map((i) => (
            <li key={i.key} className="flex items-center gap-3 border-b border-grid py-2">
              <label htmlFor={`${id}${i.key}`} className="min-w-0 flex-1 text-[13px]">
                {i.label}<span className="block text-[11px] text-muted-foreground">{i.unit} · {each(i)} each</span>
              </label>
              <Input id={`${id}${i.key}`} inputMode="decimal" autoComplete="off" placeholder="0" value={text[i.key] ?? ""} maxLength={12} aria-invalid={!!text[i.key]?.trim() && have[i.key] === 0 && !/^0+$/.test(text[i.key].trim())}
                onChange={(e) => save({ ...text, [i.key]: e.target.value })} className="h-9 w-24 text-right font-mono" />
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setAll(!all)} aria-expanded={all}>{all ? "Fewer items" : "More items"}</Button>
          {total > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => save({})}>Clear</Button>}
        </div>
      </div>
      <div aria-live="polite">
        <div className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Your points</div>
        <div className="font-mono text-[26px] leading-tight font-semibold">{total.toLocaleString("en-US")}</div>
        {total === 0 ? <p className="mt-2 text-[13px] text-muted-foreground">Fill in what you&apos;ve saved up. It stays in this browser and isn&apos;t sent anywhere.</p> : (
          <ul className="mt-3">
            {days.filter((d) => d.points > 0).map((d) => (
              <li key={d.day} className="border-t border-grid py-2.5 first:border-t-0">
                <div className="flex items-baseline justify-between gap-3 text-[13px] font-semibold"><span>Day {d.day} · {PREP_DAYS[d.day - 1].short}</span><span className="font-mono">{fmt(d.points)}</span></div>
                <span aria-hidden className="mt-1.5 block h-1.5 rounded bg-grid"><span className="block h-full rounded bg-series" style={{ width: `${(d.points / total) * 100}%` }} /></span>
                <p className="mt-1.5 text-xs text-muted-foreground">{d.items.map((i) => `${i.label} ${fmt(i.points)}`).join(", ")}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const COMMON = new Set(["build", "research", "charm", "intel", "roulette", "mythic", "epic", "advmark", "mark", "t8", "t9", "gear", "widget", "hammer", "mithril"]);
