import type { CSSProperties } from "react";
import { ArrowUp, Check, Footprints, Hand, HardHat, Shirt, Swords, type LucideIcon } from "lucide-react";
import type { GearPiece, Hero } from "@/lib/profile";
import { avatarSrc } from "@/lib/format";
import { FOCUS, heroFix, heroTroop, isFocusSlot, SLOT_NAME, type HeroFix } from "@/lib/gearFocus";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";

// In-game gear rarity colors: grey, green, blue, purple, gold, red.
export const RARITY = {
  red: { color: "#f0605a", label: "Red" },
  gold: { color: "#e9b949", label: "Gold" },
  purple: { color: "#b388eb", label: "Purple" },
  blue: { color: "#5fa2ff", label: "Blue" },
  green: { color: "#6fcf97", label: "Green" },
  grey: { color: "#9a9aa3", label: "Grey" },
} as const;
type Rarity = keyof typeof RARITY;

/** API quality keys → the colors players know (mythic is gold; 101+ enhancement is red). */
export function rarityOf(p: GearPiece): Rarity {
  if (p.red || p.quality === "legendary") return "red";
  return p.quality === "mythic" ? "gold" : p.quality === "epic" ? "purple" : p.quality === "rare" ? "blue"
    : p.quality === "uncommon" ? "green" : "grey";
}

const SLOT: Record<string, LucideIcon> = { Helmet: HardHat, Gloves: Hand, Armor: Shirt, Boots: Footprints };
const SLOTS = ["Helmet", "Gloves", "Armor", "Boots"] as const; // in-game order: Helmet, Gloves / Chest, Boots

/** Round marker used on tiles, in fix lists and in legends: upgrade next (amber ↑) or ahead (red !). */
export function Mark({ kind, className }: { kind: "up" | "ahead"; className?: string }) {
  return (
    <span aria-hidden className={cn(
      "inline-flex size-4 flex-none items-center justify-center rounded-full text-[10.5px] leading-none font-black text-black",
      kind === "up" ? "bg-warn" : "bg-bad", className)}>
      {kind === "up" ? <ArrowUp className="size-3" strokeWidth={3.25} /> : "!"}
    </span>
  );
}

/** A square gear tile tinted by rarity: slot icon, +enhancement and mastery level. */
function Tile({ rarity, icon: Icon, top, bottom, title, mark, dim }: {
  rarity: Rarity; icon: LucideIcon; top: string | null; bottom: string | null; title: string;
  mark?: "up" | "ahead" | null; // upgrade this main piece next / this other piece is ahead of a main piece
  dim?: boolean;                // not one of the hero's two main pieces
}) {
  const c = RARITY[rarity].color;
  return (
    <div className="relative min-w-0" title={title}>
      <div style={{ "--q": c } as CSSProperties}
        className={cn(
          "relative flex aspect-square flex-col items-center justify-center overflow-hidden rounded-md border transition-opacity",
          "border-[color-mix(in_oklab,var(--q)_55%,transparent)]",
          "bg-[radial-gradient(circle_at_50%_28%,color-mix(in_oklab,var(--q)_42%,transparent),color-mix(in_oklab,var(--q)_10%,var(--well))_72%)]",
          "shadow-[inset_0_1px_0_color-mix(in_oklab,var(--q)_35%,transparent),inset_0_-10px_14px_-8px_rgb(0_0_0/0.55)]",
          rarity === "red" && "ring-1 ring-[color-mix(in_oklab,var(--q)_45%,transparent)]",
          dim && "opacity-60 saturate-[0.7]",
        )}>
        {top && (
          <span className="absolute top-0.5 right-1 font-mono text-[11px] font-bold tabular-nums text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">{top}</span>
        )}
        <Icon className="size-[40%] text-[color-mix(in_oklab,var(--q)_70%,white)] drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)]" strokeWidth={1.75} aria-hidden />
        {bottom && (
          <span className="absolute inset-x-0 bottom-0 bg-black/45 text-center font-mono text-[10.5px] leading-[15px] font-semibold text-white/90">{bottom}</span>
        )}
      </div>
      {mark && <Mark kind={mark} className="absolute -top-1 -left-1 z-10 size-3.5 ring-2 ring-well [&_svg]:size-2.5" />}
    </div>
  );
}

function pieceTitle(h: Hero, p: GearPiece, ahead: boolean) {
  return `${p.name} (${SLOT_NAME[p.slot] ?? p.slot}) · ${p.red ? "Red" : p.label ?? p.quality ?? "?"} · +${p.enh ?? 0} · mastery ${p.refine ?? 0}${p.troop ? ` · ${p.troop}` : ""}${
    isFocusSlot(h, p.slot) ? " · main piece" : ahead ? " · ahead of a main piece" : ""}`;
}

/** The four gear pieces in the in-game 2×2 layout, main pieces bright and the other two dimmed. */
function GearGrid({ h, className }: { h: Hero; className?: string }) {
  const f = heroFix(h);
  const need = new Set(f?.raise.map((r) => r.slot));
  const ahead = new Set(f?.ahead);
  return (
    <div className={cn("grid flex-none grid-cols-2 gap-2.5", className)}>
      {SLOTS.map((slot) => {
        const p = h.gear.find((g) => g.slot === slot);
        const main = isFocusSlot(h, slot);
        return p ? (
          <Tile key={slot} rarity={rarityOf(p)} icon={SLOT[slot] ?? Shirt} top={p.enh ? `+${p.enh}` : null} bottom={`M${p.refine ?? 0}`}
            mark={need.has(slot) ? "up" : ahead.has(slot) ? "ahead" : null} dim={main === false}
            title={pieceTitle(h, p, ahead.has(slot))} />
        ) : <div key={slot} className="aspect-square rounded-md border border-dashed" title={`No ${SLOT_NAME[slot]}`} />;
      })}
    </div>
  );
}

const Step = ({ v, pre }: { v: [number, number] | null; pre: string }) => v ? (
  <span className="font-mono text-[12px] whitespace-nowrap tabular-nums">
    <span className="text-muted-foreground">{pre}{v[0]}</span>
    <span className="px-1 text-muted-foreground/60">→</span>
    <span className="font-semibold text-foreground">{pre}{v[1]}</span>
  </span>
) : <span className="font-mono text-[12px] text-muted-foreground/40">–</span>;

/** What to upgrade, as aligned rows: piece · gear XP from → to · forgehammer mastery from → to. */
export function FixLine({ f, className }: { f: HeroFix; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[auto_auto_auto] content-start items-center justify-start gap-x-4 gap-y-1.5 text-[12.5px]", className)}>
      <span />
      <span className="text-[10px] font-semibold tracking-wider whitespace-nowrap text-muted-foreground uppercase">Gear XP</span>
      <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">Forge</span>
      {f.raise.map((r) => (
        <div key={r.slot} className="contents">
          <span className="flex items-center gap-1.5 font-medium whitespace-nowrap"><Mark kind="up" />{SLOT_NAME[r.slot]}</span>
          <Step v={r.enh} pre="+" />
          <Step v={r.refine} pre="M" />
        </div>
      ))}
      <span className="flex items-center gap-1.5 whitespace-nowrap text-muted-foreground"><Mark kind="ahead" />Hold</span>
      <span className="col-span-2 text-muted-foreground">{f.off.map((s) => SLOT_NAME[s]).join(" and ")}</span>
    </div>
  );
}

/** Legend for the gear markers, drawn with the real markers. */
export function GearLegend({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-muted-foreground", className)}>
      <span className="flex items-center gap-1.5"><Mark kind="up" />Main piece to upgrade next</span>
      <span className="flex items-center gap-1.5"><Mark kind="ahead" />Other piece ahead of a main piece</span>
      <span className="flex items-center gap-1.5"><span aria-hidden className="size-3.5 rounded-[3px] border border-muted-foreground/40 bg-muted-foreground/15 opacity-60" />Dimmed: not a main piece</span>
    </div>
  );
}

const mainText = (h: Hero) => {
  const t = heroTroop(h);
  return t && FOCUS[t] ? FOCUS[t].map((s) => SLOT_NAME[s]).join(" + ") : null;
};

/** A hero's gear (2×2, as in game) with what to upgrade next, for the Readiness gear focus list. */
export function HeroGearStrip({ h }: { h: Hero }) {
  const f = heroFix(h);
  const troop = heroTroop(h);
  return (
    <div className="@container flex h-full flex-col rounded-lg border bg-well">
      <header className="flex items-center gap-2.5 border-b px-3 py-2">
        <Avatar src={avatarSrc(h.icon)} name={h.name} size={28} />
        <div className="min-w-0 flex-1 truncate text-[13px] font-semibold">
          {h.name} <span className="font-normal text-muted-foreground capitalize">· {troop ?? "–"}</span>
        </div>
        {mainText(h) && <span className="flex-none text-[11.5px] text-muted-foreground">Main: <span className="text-foreground">{mainText(h)}</span></span>}
      </header>
      <div className="flex flex-1 flex-col @[23rem]:flex-row @[23rem]:items-center">
        <GearGrid h={h} className="m-3 w-[6.75rem] @[23rem]:mr-1" />
        {f && <FixLine f={f} className="border-t p-3 @[23rem]:border-t-0" />}
      </div>
    </div>
  );
}

export function HeroCard({ h }: { h: Hero }) {
  const f = heroFix(h);
  const main = mainText(h);
  return (
    <article className="@container flex flex-col rounded-lg border bg-well">
      <header className="flex items-center gap-2.5 border-b px-3 py-2.5">
        <Avatar src={avatarSrc(h.icon)} name={h.name} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{h.name}</div>
          <div className="text-[12px] text-muted-foreground">
            <span className="tracking-[1px] text-brand" title={h.starLabel ?? undefined}>{"★".repeat(h.stars ?? 0)}</span> · Lv {h.level ?? "–"}
          </div>
        </div>
        <div className="flex-none text-right" title="Skill levels">
          <div className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">Skills</div>
          <div className="font-mono text-[12.5px]">{h.skills.length ? h.skills.join("/") : "–"}</div>
        </div>
      </header>
      <div className="flex items-start gap-2 p-3">
        <GearGrid h={h} className="w-[7.25rem]" />
        <div className="w-[3.25rem] flex-none">
          {h.excl ? (
            <Tile rarity="gold" icon={Swords} top={null} bottom={`Lv ${h.excl.level ?? "–"}`}
              title={`${h.excl.name} (exclusive)${h.excl.attrs.length ? ": " + h.excl.attrs.join(", ") : ""}`} />
          ) : (
            <div className="flex aspect-square items-center justify-center rounded-md border border-dashed text-muted-foreground/60" title="No exclusive gear">
              <Swords className="size-4" aria-hidden />
            </div>
          )}
          <div className="mt-1 text-center text-[9.5px] font-semibold tracking-wider text-muted-foreground uppercase">Excl.</div>
        </div>
        {main && (
          <div className="ml-auto self-center text-right text-[11.5px] leading-snug text-muted-foreground">
            <div className="text-[10px] font-semibold tracking-wider uppercase">Main</div>
            <div className="text-foreground">{main}</div>
          </div>
        )}
      </div>
      <div className="mt-auto border-t px-3 py-2.5">
        {f ? <FixLine f={f} /> : main ? (
          <div className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <Check className="size-4 text-good" aria-hidden />Main pieces lead · gear well focused
          </div>
        ) : <div className="text-[12.5px] text-muted-foreground">Troop type unknown</div>}
      </div>
    </article>
  );
}
