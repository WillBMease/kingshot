import { Fragment, type CSSProperties } from "react";
import { Footprints, Hand, HardHat, Shirt, Swords, type LucideIcon } from "lucide-react";
import type { GearPiece, Hero } from "@/lib/profile";
import { avatarSrc } from "@/lib/format";
import { auditHero, FOCUS, heroTroop, isFocusSlot, issueText, SLOT_NAME } from "@/lib/gearFocus";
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

/** A square gear tile tinted by rarity: slot icon, +enhancement and mastery level. */
function Tile({ rarity, icon: Icon, top, bottom, title, focus, flag }: {
  rarity: Rarity; icon: LucideIcon; top: string | null; bottom: string | null; title: string;
  focus?: boolean; // one of the hero's two focus pieces for gear XP and forgehammers
  flag?: boolean;  // an off piece that's ahead of a focus piece
}) {
  const c = RARITY[rarity].color;
  return (
    <div title={title} style={{ "--q": c } as CSSProperties}
      className={cn(
        "relative flex aspect-square min-w-0 flex-col items-center justify-center overflow-hidden rounded-md border",
        "border-[color-mix(in_oklab,var(--q)_55%,transparent)]",
        "bg-[radial-gradient(circle_at_50%_28%,color-mix(in_oklab,var(--q)_42%,transparent),color-mix(in_oklab,var(--q)_10%,var(--well))_72%)]",
        "shadow-[inset_0_1px_0_color-mix(in_oklab,var(--q)_35%,transparent),inset_0_-10px_14px_-8px_rgb(0_0_0/0.55)]",
        rarity === "red" && "ring-1 ring-[color-mix(in_oklab,var(--q)_45%,transparent)]",
      )}>
      {focus && (
        <span aria-hidden className="absolute top-1 left-1 size-1.5 rounded-full bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]" />
      )}
      {flag && (
        <span aria-hidden className="absolute top-0.5 left-1 font-mono text-[11px] leading-none font-bold text-warn [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">!</span>
      )}
      {top && (
        <span className="absolute top-0.5 right-1 font-mono text-[11px] font-bold text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">{top}</span>
      )}
      <Icon className="size-[42%] text-[color-mix(in_oklab,var(--q)_70%,white)] drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)]" strokeWidth={1.75} aria-hidden />
      {bottom && (
        <span className="absolute inset-x-0 bottom-0 bg-black/45 text-center font-mono text-[10.5px] leading-[16px] font-semibold text-white/90">{bottom}</span>
      )}
    </div>
  );
}

const SLOTS = ["Helmet", "Gloves", "Armor", "Boots"] as const;

function pieceTitle(h: Hero, p: GearPiece, ahead: boolean) {
  return `${p.name} (${SLOT_NAME[p.slot] ?? p.slot}) · ${p.red ? "Red" : p.label ?? p.quality ?? "?"} · +${p.enh ?? 0} · mastery ${p.refine ?? 0}${p.troop ? ` · ${p.troop}` : ""}${
    isFocusSlot(h, p.slot) ? " · focus piece" : ahead ? " · off piece ahead of a focus piece" : ""}`;
}

/** A compact hero + its four gear pieces, with focus dots and "!" on off pieces that are ahead. */
export function HeroGearStrip({ h }: { h: Hero }) {
  const audit = auditHero(h);
  const ahead = new Set(audit?.issues.map((i) => i.off.slot));
  const troop = heroTroop(h);
  // focus pieces first, then the off pieces, split by a divider
  const focus: readonly string[] = (troop && FOCUS[troop]) || [];
  const order = [...focus, ...SLOTS.filter((s) => !focus.includes(s))];
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-well p-1.5 pr-2"
      title={audit?.issues.map(issueText).join("\n")}>
      <Avatar src={avatarSrc(h.icon)} name={h.name} size={36} />
      <div className="w-16 min-w-0 leading-tight sm:w-20">
        <div className="truncate text-[13px] font-semibold">{h.name}</div>
        <div className="text-[11.5px] text-muted-foreground capitalize">{troop ?? "–"}</div>
      </div>
      <div className="flex items-center gap-1">
        {order.map((slot, i) => {
          const p = h.gear.find((g) => g.slot === slot);
          return (
            <Fragment key={slot}>
              {i === 2 && <span aria-hidden className="mx-0.5 h-8 w-px bg-border" />}
              {p ? (
                <div className="w-11">
                  <Tile rarity={rarityOf(p)} icon={SLOT[slot] ?? Shirt} top={p.enh ? `+${p.enh}` : null} bottom={`M${p.refine ?? 0}`}
                    focus={focus.includes(slot)} flag={ahead.has(slot)} title={pieceTitle(h, p, ahead.has(slot))} />
                </div>
              ) : <div className="aspect-square w-11 rounded-md border border-dashed" title={`No ${SLOT_NAME[slot]}`} />}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

export function HeroCard({ h }: { h: Hero }) {
  const pieces = SLOTS.map((slot) => h.gear.find((g) => g.slot === slot) ?? null);
  const ahead = new Set(auditHero(h)?.issues.map((i) => i.off.slot));
  return (
    <article className="rounded-lg border bg-well p-3">
      <header className="mb-3 flex items-center gap-2.5">
        <Avatar src={avatarSrc(h.icon)} name={h.name} size={44} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{h.name}</div>
          <div className="text-[12.5px] text-muted-foreground">
            <span className="tracking-[1px] text-brand" title={h.starLabel ?? undefined}>{"★".repeat(h.stars ?? 0)}</span> · Lv {h.level ?? "–"}
          </div>
        </div>
        <div className="flex-none text-right text-[11px] text-muted-foreground" title="Skill levels">
          <div className="tracking-wider uppercase">Skills</div>
          <div className="font-mono text-[12.5px] text-foreground">{h.skills.length ? h.skills.join("/") : "–"}</div>
        </div>
      </header>
      <div className="grid grid-cols-5 gap-2">
        {pieces.map((p, i) => p ? (
          <Tile key={p.slot} rarity={rarityOf(p)} icon={SLOT[p.slot] ?? Shirt}
            top={p.enh ? `+${p.enh}` : null} bottom={`M${p.refine ?? 0}`}
            focus={isFocusSlot(h, p.slot) === true} flag={ahead.has(p.slot)}
            title={pieceTitle(h, p, ahead.has(p.slot))} />
        ) : (
          <div key={i} className="aspect-square rounded-md border border-dashed" title="Empty slot" />
        ))}
        {h.excl ? (
          <Tile rarity="gold" icon={Swords} top={null} bottom={`Lv ${h.excl.level ?? "–"}`}
            title={`${h.excl.name} (exclusive)${h.excl.attrs.length ? ": " + h.excl.attrs.join(", ") : ""}`} />
        ) : (
          <div className="flex aspect-square items-center justify-center rounded-md border border-dashed text-muted-foreground/60" title="No exclusive gear">
            <Swords className="size-4" aria-hidden />
          </div>
        )}
      </div>
    </article>
  );
}
