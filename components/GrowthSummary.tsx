// "Growth & activity" on the player page: the pace and habits worth knowing before taking someone in.
import { fmt } from "@/lib/format";
import type { Growth } from "@/lib/growth";
import { Delta } from "./Delta";
import { Section } from "./kit";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function GrowthSummary({ g }: { g: Growth }) {
  if (g.steps < 1) {
    return (
      <Section title="Growth & activity">
        <p className="text-muted-foreground">Growth shows here once we have a second day of readings for this player.</p>
      </Section>
    );
  }
  const items: [string, React.ReactNode, React.ReactNode][] = [
    g.gain7 != null
      ? ["Last 7 days", <Delta key="d" value={g.gain7} />, "power gained"]
      : [`Last ${plural(g.span, "day")}`, <Delta key="d" value={g.total} />, "all the history we have so far"],
    ["Last 30 days", g.gain30 != null ? <Delta value={g.gain30} /> : "–", g.gain30 != null ? "power gained" : "needs a month of readings"],
    ["Pace", g.perDay != null ? `${g.perDay >= 0 ? "+" : ""}${fmt(Math.round(g.perDay))}/day` : "–",
      g.pctPerWeek != null ? `${g.pctPerWeek >= 0 ? "+" : ""}${g.pctPerWeek.toFixed(1)}% a week over ${plural(g.span, "day")}` : `over ${plural(g.span, "day")}`],
    ["Growing", `${g.upDays} of ${g.steps}`, "readings where power went up"],
    ["Town Center", g.tcUps ? `+${g.tcUps}` : "0", g.tcUps ? plural(g.tcUps, "upgrade") + " seen" : "no upgrades seen"],
    ["Alliances", String(g.alliances), [g.switches && plural(g.switches, "switch", "switches"), g.cityMoves && plural(g.cityMoves, "city move"),
      g.renames && plural(g.renames, "rename")].filter(Boolean).join(" · ") || "no switches, moves or renames"],
  ];
  return (
    <Section title="Growth & activity" description={`Over the ${plural(g.span, "day")} we've tracked them.`}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {items.map(([label, value, foot]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{label}</dt>
            <dd className="font-mono text-lg leading-tight font-semibold">{value}</dd>
            <dd className="text-xs text-muted-foreground">{foot}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
