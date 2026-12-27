// The matchup in a few plain findings, written from the numbers so they stay true as both kingdoms change.
import { HOME } from "./config.ts";
import { fmt } from "./format.ts";
import type { KingdomAge } from "./kingdomAge.ts";
import { CASTLE } from "./kvkCastle.ts";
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
  // Total kills can come down to one player, so say who, and prefer what happened this week.
  if (m && m.week.us + m.week.them > 0 && Math.max(m.week.us, m.week.them) > 1.5 * Math.min(m.week.us, m.week.them)) {
    const theirs = m.week.them > m.week.us, top = theirs ? m.killers.theirs[0] : m.killers.ours[0], total = Math.max(m.week.us, m.week.them);
    out.push({
      tone: theirs ? "warn" : "good", title: theirs ? "They've been fighting more lately" : "We've been fighting more lately",
      detail: `${fmt(m.week.them)} kills by their top alliances over the last week, ${fmt(m.week.us)} by ours.${top && top.week > total * 0.25 ? ` ${top.name} [${top.abbr}] alone made ${fmt(top.week)} of them.` : ""} Players who are fighting now are the likeliest to turn up on battle day.`,
    });
  }
  if (m) {
    const quiet = m.alliances.filter((a) => !a.ours).slice(0, 6).filter((a) => a.known >= 30 && a.active / a.known < 0.8);
    if (quiet.length) out.push({
      tone: "info", title: quiet.length === 1 ? `[${quiet[0].abbr}] has gone quiet` : "Some of their alliances have gone quiet",
      detail: `${quiet.map((a) => `${Math.round((1 - a.active / a.known) * 100)}% of [${a.abbr}]`).join(", ")} showed no growth or kills in the last three days, so they may turn up with fewer players than their size suggests.`,
    });
  }
  const tu = k?.us?.by.troops?.value, tt = k?.me.by.troops?.value;
  if (tu && tt && Math.abs(tu / tt - 1) > 0.02) out.push({
    tone: tu > tt ? "good" : "warn", title: tu > tt ? "We have more troops" : "They have more troops",
    detail: `${percent(Math.abs(tu / tt - 1))} ${tu > tt ? "more" : "less"} troop power than ${them}. In ${CASTLE.moreTroops.n + CASTLE.fewerTroops.n} castle battles we checked, attackers with more troops won ${CASTLE.moreTroops.won} of ${CASTLE.moreTroops.n}, those with fewer ${CASTLE.fewerTroops.won} of ${CASTLE.fewerTroops.n}.`,
  });
  return out;
}

export const strongNote = `Fighters score ${STRONG} or more; 100 is the average of [${HOME.tag}]'s ten strongest.`;
