import type { GearPiece, Hero } from "@/lib/profile";
import { avatarSrc } from "@/lib/format";
import { Avatar } from "./Avatar";

/** Gear quality chip: the label carries the meaning, the color just reinforces it. */
export function GearChip({ p }: { p: GearPiece }) {
  // API quality keys → the in-game color names players know (legendary is shown in game as Red).
  const cls = p.red || p.quality === "legendary" ? "q-red"
    : p.quality === "mythic" ? "q-mythic" : p.quality === "epic" ? "q-epic"
    : p.quality === "rare" ? "q-blue" : p.quality === "uncommon" ? "q-green" : "q-other";
  const label = p.red ? "Red" : p.label?.replace(/ Gear$/, "") ?? p.quality ?? "?";
  return <span className={`qchip ${cls}`}>{label}</span>;
}

export function HeroCard({ h }: { h: Hero }) {
  return (
    <article className="hero">
      <header className="hero-head">
        <Avatar src={avatarSrc(h.icon)} name={h.name} size={44} />
        <div>
          <div className="hero-name">{h.name}</div>
          <div className="hero-meta">
            <span title={h.starLabel ?? undefined}>{"★".repeat(h.stars ?? 0)}</span> · Lv {h.level ?? "–"}
          </div>
        </div>
      </header>
      <dl className="hero-stats">
        <div><dt>Skills</dt><dd>{h.skills.length ? h.skills.join(" / ") : "–"}</dd></div>
        <div>
          <dt>Exclusive</dt>
          <dd title={h.excl ? `${h.excl.name}${h.excl.attrs.length ? ": " + h.excl.attrs.join(", ") : ""}` : undefined}>
            {h.excl ? `Lv ${h.excl.level}` : "none"}
          </dd>
        </div>
      </dl>
      <table className="hero-gear">
        <tbody>
          {h.gear.map((p) => (
            <tr key={p.slot} title={`${p.name}${p.troop ? ` (${p.troop})` : ""}`}>
              <td>{p.slot}</td>
              <td className="num">+{p.enh ?? 0}</td>
              <td className="num" title="Mastery forging level">M{p.refine ?? 0}</td>
              <td><GearChip p={p} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
