import type { CSSProperties } from "react";
import type { GovGearItem } from "@/lib/profile";
import { avatarSrc, fmt, when } from "@/lib/format";
import { charmLevels, charmSummary, GOV_SLOTS, tierName, govRarity, TROOP_LABEL, TROOPS } from "@/lib/govGear";
import type { Estimate, Fit, GovEstimate } from "@/lib/govEstimate";
import { cn } from "@/lib/utils";
import { RARITY } from "./HeroCard";

/** Governor gear grouped by the troop type each piece boosts, with the three charm levels under each piece. */
export function GovGearPanel({ items, seenAt }: { items: GovGearItem[]; seenAt?: string | null }) {
  const s = charmSummary(items);
  const score = items.reduce((a, i) => a + (i.score ?? 0), 0);
  return (
    <div className="space-y-3">
      {seenAt && (
        <p className="rounded-lg border border-dashed px-3 py-2 text-[13px] text-muted-foreground">
          Hidden in game now. This is their gear as last seen visible, on {when(seenAt)}; it may have grown since.
        </p>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
        <span>Gear score <b className="font-mono font-semibold text-foreground">{fmt(score)}</b></span>
        {s && s.slots > 0 ? (
          <>
            <span>Charms <b className="font-mono font-semibold text-foreground">{s.slots}</b> slots</span>
            <span>Avg charm <b className="font-mono font-semibold text-foreground">Lv {s.avg?.toFixed(1)}</b></span>
            <span>Lowest <b className="font-mono font-semibold text-foreground">Lv {s.min}</b></span>
          </>
        ) : <span>Charms not unlocked (Town Center 25)</span>}
      </div>
      <div className="grid gap-2.5 sm:grid-cols-3">
        {TROOPS.map((t) => {
          const avg = s?.byTroop[t].avg;
          return (
            <div key={t} className="rounded-lg border bg-well/60 p-2.5">
              <div className="mb-2 flex items-baseline justify-between gap-2 text-[12px]">
                <span className="font-medium">{TROOP_LABEL[t]}</span>
                {avg != null && <span className="text-muted-foreground">charms <b className="font-mono font-semibold text-foreground">Lv {avg.toFixed(1)}</b></span>}
              </div>
              <div className="space-y-2">
                {GOV_SLOTS[t].map((slot) => {
                  const i = items.find((x) => x.slot === slot);
                  return i ? <Piece key={slot} i={i} /> : (
                    <div key={slot} className="flex h-11 items-center rounded-md border border-dashed px-2 text-[12px] text-muted-foreground">No {slot.toLowerCase()}</div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Piece({ i }: { i: GovGearItem }) {
  const c = RARITY[govRarity(i)].color;
  const charms = charmLevels(i);
  const stars = i.star ?? 0;
  return (
    <div className="flex min-w-0 items-center gap-2.5" title={`${i.name} · ${tierName(i.tier)}${stars ? ` ${stars}★` : ""} · Lv ${i.level ?? 0} · score ${fmt(i.score)}`}>
      <div style={{ "--q": c } as CSSProperties}
        className={cn(
          "relative flex size-11 flex-none items-center justify-center overflow-hidden rounded-md border",
          "border-[color-mix(in_oklab,var(--q)_55%,transparent)]",
          "bg-[radial-gradient(circle_at_50%_28%,color-mix(in_oklab,var(--q)_42%,transparent),color-mix(in_oklab,var(--q)_10%,var(--well))_72%)]",
        )}>
        {i.icon && (
          // eslint-disable-next-line @next/next/no-img-element -- remote game CDN image; no optimization needed
          <img src={avatarSrc(i.icon) ?? undefined} alt="" width={36} height={36} loading="lazy" decoding="async" referrerPolicy="no-referrer"
            className="size-9 object-contain drop-shadow-[0_1px_2px_rgb(0_0_0/0.6)]" />
        )}
        {i.level != null && (
          <span className="absolute inset-x-0 bottom-0 bg-black/50 text-center font-mono text-[9.5px] leading-[13px] font-semibold text-white/90">Lv {i.level}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] leading-tight font-medium">{i.name}</div>
        <div className="mt-0.5 truncate text-[11px] leading-tight text-muted-foreground">
          <span style={{ color: c }}>{tierName(i.tier)}</span>
          {stars > 0 && <span className="ml-1 text-[#e9b949]">{"★".repeat(stars)}</span>}
        </div>
        <div className="mt-1 flex gap-1">
          {charms.length ? charms.map((lv, k) => (
            <span key={k} className="min-w-[1.6rem] rounded-[4px] border bg-card px-1 text-center font-mono text-[10.5px] leading-[16px] font-semibold tabular-nums" title={`Charm slot ${k + 1}: level ${lv}`}>
              {lv}
            </span>
          )) : <span className="text-[10.5px] text-muted-foreground/70">no charms</span>}
        </div>
      </div>
    </div>
  );
}

/** Hidden governor gear never captured: a best guess from Mystic Trial progress with a likely range. */
export function GovEstimateCard({ e }: { e: GovEstimate }) {
  const { gear, charm, cal } = e;
  if (!gear && !charm)
    return <p className="text-muted-foreground">This player hides their governor gear, and has no Molten Fort or Crystal Cave result to estimate from.</p>;
  const fit = (f: Fit | null, what: string) =>
    f && `fit on ${f.n} ${what}, R² ${f.r2.toFixed(2)}`;
  const gearFit = fit(cal.gear, "players who show their gear");
  const footer = (est: Estimate, note: string | null) =>
    <>From {est.basis}{est.beyond && " · further than any calibration player"}{note && ` · ${note}`}</>;
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted-foreground">
        Hidden in game. Estimates come from Mystic Trials: Molten Fort mostly tests governor gear and Crystal Cave charms.
        Strong heroes also help in Molten Fort, so the range is wider for the strongest players.
      </p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <EstTile title="Governor gear" badge="estimate" main={gear && <>≈ {gear.label}</>}
          sub={gear && <>typical piece · likely {gear.range}</>} footer={gear && footer(gear, gearFit)} />
        <EstTile title="Charms" badge="estimate" main={charm && <>≈ Lv {charm.value.toFixed(1)}</>}
          sub={charm && <>average charm · likely Lv {charm.lo.toFixed(1)} – {charm.hi.toFixed(1)}</>}
          footer={charm && footer(charm, fit(cal.charm, "players who show their charms"))} />
      </div>
    </div>
  );
}

function EstTile({ title, badge, main, sub, footer }: {
  title: string; badge: string; main: React.ReactNode; sub: React.ReactNode; footer: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed bg-well/60 p-3">
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="font-medium">{title}</span>
        <span className="rounded-full border px-1.5 text-[10.5px] tracking-wide text-muted-foreground uppercase">{badge}</span>
      </div>
      {main ? (
        <>
          <div className="mt-1.5 font-mono text-[17px] font-semibold">{main}</div>
          <div className="mt-0.5 text-[12px] text-muted-foreground">{sub}</div>
          <div className="mt-2 text-[11px] text-muted-foreground/80">{footer}</div>
        </>
      ) : <div className="mt-1.5 text-[12.5px] text-muted-foreground">No trial result to estimate from.</div>}
    </div>
  );
}
