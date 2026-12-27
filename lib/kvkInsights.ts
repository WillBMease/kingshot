// The matchup in a few plain findings, written from the numbers so they stay true as both kingdoms change.
import { HOME } from "./config.ts";
import { fmt } from "./format.ts";
import type { KingdomAge } from "./kingdomAge.ts";
import { STRONG, type Matchup } from "./kvkMatchup.ts";
import type { Outlook } from "./kvkOutlook.ts";
import type { Insight } from "./stats.ts";

/** 0.38 → "38%". */
export const percent = (x: number) => `${Math.round(x * 100)}%`;
/** "38%", or "36–45%" when the two readings differ. */
export const oddsText = (o: { low: number; high: number }) => {
  const a = Math.round(o.low * 100), b = Math.round(o.high * 100);
  return b - a < 3 ? `${Math.round((a + b) / 2)}%` : `${a}–${b}%`;
};
/** A log ratio as a plain percentage: how much stronger the stronger side is. */
export const gapText = (gap: number) => `${((Math.exp(Math.abs(gap)) - 1) * 100).toFixed(1)}%`;

const growth = (list: Matchup["alliances"]) => {
  const known = list.filter((a) => a.gain7 != null);
  const now = known.reduce((s, a) => s + a.power, 0), gain = known.reduce((s, a) => s + a.gain7!, 0);
  return known.length >= 3 && now > gain ? gain / (now - gain) : null;
};

export function matchupInsights(opponent: number, m: Matchup | null, o: Outlook | null, k: KingdomAge | null): Insight[] {
  const out: Insight[] = [], them = `#${opponent}`;
  if (o?.odds) {
    const { gap, similar } = o.odds, chance = (o.odds.low + o.odds.high) / 2, even = chance > 0.45 && chance < 0.55;
    out.push({
      tone: even ? "info" : chance > 0.5 ? "good" : "warn",
      title: even ? "Preparation looks close to even" : chance > 0.5 ? `We're favoured in preparation (${oddsText(o.odds)})` : `Preparation is uphill: a ${oddsText(o.odds)} chance`,
      detail: `${gap >= 0 ? "We're" : `${them} is`} ${gapText(gap)} stronger across alliances, top players, heroes and governor gear. Last season ${similar.won} of the ${similar.n} kingdoms with a gap closest to ours won it.`,
    });
  }
  if (m) {
    const ours = m.alliances.filter((a) => a.ours), theirs = m.alliances.filter((a) => !a.ours);
    const duel = m.duels, first = duel?.rows[0];
    if (duel && first) {
      const ahead = duel.rows.filter((r) => duel.home.leaders > r.leaders && duel.home.joiners > r.joiners).length;
      const all = ahead === duel.rows.length;
      const close = Math.abs(duel.home.joiners / first.joiners - 1) < 0.1;
      out.push({
        tone: all ? "good" : ahead ? "info" : "warn",
        title: all ? `[${HOME.tag}] is stronger than any alliance they have` : ahead ? `[${HOME.tag}] is stronger than ${ahead} of their top ${duel.rows.length} alliances` : `[${HOME.tag}] is behind their top alliances`,
        detail: `Rally leaders average ${Math.round(duel.home.leaders)} against ${Math.round(first.leaders)} for [${first.abbr}], and the next 60 members ${Math.round(duel.home.joiners)} against ${Math.round(first.joiners)}${close ? ", so it's close below the leaders" : ""}. One alliance holds the castle, so this matters more on battle day than kingdom totals.`,
      });
    }
    const top = m.best.find((b) => b.n === 50);
    if (top) out.push({
      tone: top.us >= top.them ? "good" : "warn",
      title: `We have ${top.us} of the 50 strongest fighters`,
      detail: `${them} has the other ${top.them}. Of the strongest ten, ${m.best[0].us} are ours.`,
    });
    const strongUs = ours.slice(1, 4), strongThem = theirs.slice(1, 4);
    if (strongUs.length === 3 && strongThem.length === 3) {
      const a = strongUs.reduce((s, x) => s + x.power, 0), b = strongThem.reduce((s, x) => s + x.power, 0);
      if (Math.abs(a / b - 1) > 0.02) out.push({
        tone: a > b ? "good" : "warn",
        title: a > b ? "Our second line is stronger too" : "Their second line is stronger",
        detail: `Alliances 2 to 4: ${strongThem.map((x) => `[${x.abbr}]`).join(", ")} hold ${fmt(b)} against ${fmt(a)} for our ${strongUs.map((x) => `[${x.abbr}]`).join(", ")}. ${a > b ? "We can put pressure on more than one building." : "They can attack or hold several turrets at once, so ours need help covering them."}`,
      });
    }
    const gu = growth(ours), gt = growth(theirs);
    if (gu != null && gt != null && Math.abs(gu - gt) > 0.005) out.push({
      tone: gu > gt ? "good" : "warn",
      title: gu > gt ? "We're growing faster" : "They're growing faster",
      detail: `Top alliances gained ${(gu * 100).toFixed(1)}% here and ${(gt * 100).toFixed(1)}% in ${them} over the last week.`,
    });
    const threats = m.enemies.filter((e) => e.above < 5);
    if (threats.length) out.push({
      tone: "warn", title: threats.length === 1 ? "One player to plan around" : `${threats.length} players to plan around`,
      detail: `They'd be in [${HOME.tag}]'s top five. Expect them to lead rallies or anchor a garrison.`,
      members: threats.map((e) => ({ uid: e.uid, name: e.name, avatar: e.avatar, note: `[${e.abbr}] ${Math.round(e.score ?? 0)}` })),
    });
  }
  const ku = k?.us?.by.kills?.value, kt = k?.me.by.kills?.value;
  if (ku && kt && Math.abs(kt / ku - 1) > 0.05) out.push({
    tone: kt > ku ? "warn" : "good", title: kt > ku ? "They've fought more" : "We've fought more",
    detail: `Their top 100 have ${fmt(kt)} kills between them, ours ${fmt(ku)} (${kt > ku ? "+" : "−"}${Math.round(Math.abs(kt / ku - 1) * 100)}%).`,
  });
  return out;
}

export const strongNote = `Fighters score ${STRONG} or more; 100 is the average of [${HOME.tag}]'s ten strongest.`;
