import type { GearPiece, Hero } from "@/lib/profile";
import { avatarSrc } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";

// In-game quality colours: deeper shades on the light theme, the brighter originals on dark.
const QUALITY = {
  red: "text-[#c2410c] dark:text-[#f07167]",
  mythic: "text-[#a16207] dark:text-[#e9b949]",
  epic: "text-[#7c3aed] dark:text-[#b388eb]",
  blue: "text-[#1d4ed8] dark:text-[#6aa9ff]",
  green: "text-[#15803d] dark:text-[#6fcf97]",
  other: "text-muted-foreground",
} as const;

/** Gear quality chip: the label carries the meaning, the color just reinforces it. */
export function GearChip({ p }: { p: GearPiece }) {
  // API quality keys → the in-game color names players know (legendary is shown in game as Red).
  const q: keyof typeof QUALITY = p.red || p.quality === "legendary" ? "red"
    : p.quality === "mythic" ? "mythic" : p.quality === "epic" ? "epic"
    : p.quality === "rare" ? "blue" : p.quality === "uncommon" ? "green" : "other";
  const label = p.red ? "Red" : p.label?.replace(/ Gear$/, "") ?? p.quality ?? "?";
  return (
    <span className={cn("inline-block rounded-[5px] border border-current px-1.5 text-[11.5px] font-semibold whitespace-nowrap", QUALITY[q])}>
      {label}
    </span>
  );
}

export function HeroCard({ h }: { h: Hero }) {
  return (
    <article className="rounded-lg border bg-well p-3">
      <header className="mb-2 flex items-center gap-2.5">
        <Avatar src={avatarSrc(h.icon)} name={h.name} size={44} />
        <div className="min-w-0">
          <div className="truncate font-semibold">{h.name}</div>
          <div className="text-[12.5px] text-muted-foreground">
            <span className="tracking-[1px] text-brand" title={h.starLabel ?? undefined}>{"★".repeat(h.stars ?? 0)}</span> · Lv {h.level ?? "–"}
          </div>
        </div>
      </header>
      <dl className="mb-2 flex gap-4 text-[12.5px]">
        <div>
          <dt className="text-[11px] tracking-wider text-muted-foreground uppercase">Skills</dt>
          <dd className="font-mono">{h.skills.length ? h.skills.join(" / ") : "–"}</dd>
        </div>
        <div>
          <dt className="text-[11px] tracking-wider text-muted-foreground uppercase">Exclusive</dt>
          <dd className="font-mono" title={h.excl ? `${h.excl.name}${h.excl.attrs.length ? ": " + h.excl.attrs.join(", ") : ""}` : undefined}>
            {h.excl ? `Lv ${h.excl.level}` : "none"}
          </dd>
        </div>
      </dl>
      <table className="w-full text-[12.5px]">
        <tbody>
          {h.gear.map((p) => (
            <tr key={p.slot} title={`${p.name}${p.troop ? ` (${p.troop})` : ""}`} className="border-b border-grid last:border-0">
              <td className="px-1 py-[3px]">{p.slot}</td>
              <td className="px-1 py-[3px] text-right font-mono whitespace-nowrap">+{p.enh ?? 0}</td>
              <td className="px-1 py-[3px] text-right font-mono whitespace-nowrap" title="Mastery forging level">M{p.refine ?? 0}</td>
              <td className="px-1 py-[3px] text-right"><GearChip p={p} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
