import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { CalendarPlus } from "lucide-react";
import { KID } from "@/lib/config";
import { getCalendar } from "@/lib/calendar";
import { getKvk } from "@/lib/events";
import { DISPLAY_TZ } from "@/lib/format";
import { getLive } from "@/lib/kvkOutlook";
import { battleMessages, battleSteps } from "@/lib/kvkBattle";
import { CASTLE } from "@/lib/kvkCastle";
import { prepDates } from "@/lib/kvkPrep";
import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/CopyButton";
import { Countdown } from "@/components/Countdown";
import { PageHeader, Placeholder, Section, Stat, StatGrid, Subhead } from "@/components/kit";
import { startsAt } from "@/components/KvkPrep";
import { KvkTabs } from "@/components/KvkTabs";
import { EDGE, NUM, STICKY, TH } from "@/components/table-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "KvK battle day" };

export default function Page() {
  return (
    <Suspense fallback={<><Placeholder className="h-20" /><Placeholder className="h-[420px]" /></>}>
      <Body />
    </Suspense>
  );
}

const time = (ms: number, tz: string) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz, ...(tz === "UTC" ? { hour12: false } : { timeZoneName: "short" }) });
const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { weekday: "short", timeZone: DISPLAY_TZ });

const FORMATIONS: [string, string, string][] = [
  ["Attacking a building", "50 / 20 / 30", "The usual rally mix"],
  ["Holding a building", "60 / 20 / 20", "Infantry takes the hits"],
  ["They're mostly infantry", "30 / 20 / 50", "Archers beat infantry"],
  ["They're mostly cavalry", "60 / 10 / 30", "Infantry beats cavalry"],
  ["They're mostly archers", "30 / 50 / 20", "Cavalry beats archers"],
];

const Points = ({ items }: { items: ReactNode[] }) => (
  <ul className="list-disc space-y-1.5 pl-5 text-[13px] marker:text-border">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
);

async function Body() {
  await connection();
  const [k, { events, now }, live] = await Promise.all([getKvk(), getCalendar(), getLive()]);
  const vs = k && !k.bye ? k.opponent : null, dates = vs != null ? prepDates(k!.days.find((d) => d.day === 1)?.beginAt, events) : null;
  const steps = dates ? battleSteps(dates) : [], next = steps.find((s) => (s.until ?? s.at) > now);
  const role = live?.day === 5 && live.ours !== live.theirs ? (live.ours > live.theirs ? "We attack" : "We defend") : "Not decided";
  return (
    <>
      <PageHeader title="KvK battle day" sub={vs != null ? <>#{KID} vs #{vs} · times, roles and what to send</> : <>Times, roles and what to send</>}
        actions={dates && <Button asChild variant="outline" className="h-10 px-4"><a href="/kvk/calendar.ics"><CalendarPlus aria-hidden />Add to calendar</a></Button>} />
      <KvkTabs current="/kvk/battle" />
      <StatGrid cols={4}>
        <Stat label="Borders open" value={<span className="text-lg sm:text-xl">{dates ? startsAt(dates.battle) : "–"}</span>} foot={dates && now < dates.battle ? <>In <Countdown to={dates.battle} now={now} /></> : undefined} />
        <Stat label="Castle opens" value={<span className="text-lg sm:text-xl">{dates ? time(dates.battle + 2 * 3_600_000, DISPLAY_TZ) : "–"}</span>} foot="12:00 UTC" />
        <Stat label="Our side" value={<span className="text-lg sm:text-xl">{role}</span>} foot="Winning preparation means attacking" />
        <Stat label="Attackers win" value={`${CASTLE.attackerWon} of ${CASTLE.battles}`} foot="Castles we checked" />
      </StatGrid>

      {steps.length > 0 && (
        <Section title="Hour by hour" description={dates!.known ? "From the event's own dates and community guides." : "Expected, from the game calendar and community guides."}>
          <ol>
            {steps.map((s) => (
              <li key={s.title} className="grid gap-x-6 border-t border-grid py-3 first:border-t-0 sm:grid-cols-[11rem_1fr]">
                <div className="text-[13px]"><span className="font-mono font-semibold">{day(s.at)} {time(s.at, DISPLAY_TZ)}</span><span className="block font-mono text-xs text-muted-foreground max-sm:ml-2 max-sm:inline">{time(s.at, "UTC")} UTC</span></div>
                <div><h3 className="flex items-center gap-2 text-sm font-semibold">{s.title}{next === s && now > steps[0].at && <Badge variant="info">Next</Badge>}</h3><p className="mt-0.5 text-[13px] text-muted-foreground">{s.text}</p></div>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section title="What to do, by role">
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          <div><Subhead>Rally leaders</Subhead><Points items={[
            "Your own buffs, gear and heroes decide the rally, so put the kingdom's strongest players here and use your attack boosts.",
            "Agree who leads which building before it opens, with a second leader ready for each.",
            "Send two rallies at one building so they land 1 to 5 seconds apart. Compare march times first.",
            "Watch what they garrison with and change your troop mix to beat it.",
          ]} /></div>
          <div><Subhead>Joiners</Subhead><Points items={[
            "Only your first hero's first skill counts. Attacking: Chenko, Amadeus, Yeonwoo or Amane. Holding: Saul, Gordon, Howard or Fahd.",
            "Send your highest tier troops in the leader's mix. You don't need your own buffs.",
            "Joining a castle or turret rally drops your shield, so heal and hide what you can't afford to lose first.",
            "You can only be in one building at a time.",
          ]} /></div>
          <div><Subhead>Turret teams</Subhead><Points items={[
            "Each turret we hold makes our castle troops hit harder: 8%, 12%, 15% and 20% for one to four.",
            "Turrets the enemy holds chip away at our troops inside the castle.",
            "Send an alliance where it's stronger than the one it will meet. The Matchup page has every pairing.",
          ]} /></div>
          <div><Subhead>Everyone else</Subhead><Points items={[
            "Stay shielded unless you're in a rally or a garrison, and never leave troops outside overnight.",
            "Reinforce whoever is being attacked, and tap help on every heal.",
            "Hunt players near your own level who you should beat. The Scouting page lists yours.",
            "Don't switch alliance once the battle is on: one guide says it resets your points.",
          ]} /></div>
        </div>
      </Section>

      <Section flush title="Troop mixes" description="Infantry, cavalry and archers, in percent. Each type beats one other by about a tenth, so matching what's inside is worth doing but strength comes first.">
        <Table className={EDGE}>
          <TableHeader><TableRow className="hover:bg-transparent"><TableHead className={cn(TH, STICKY)}>When</TableHead><TableHead className={cn(TH, "text-right")}>Inf / Cav / Arch</TableHead><TableHead className={cn(TH, "hidden sm:table-cell")}>Why</TableHead></TableRow></TableHeader>
          <TableBody>{FORMATIONS.map(([w, mix, why]) => <TableRow key={w} className="border-grid"><TableCell className={STICKY}>{w}</TableCell><TableCell className={NUM}>{mix}</TableCell><TableCell className="hidden text-muted-foreground sm:table-cell">{why}</TableCell></TableRow>)}</TableBody>
        </Table>
      </Section>

      <Section title="Getting troops back">
        <Points items={[
          "Clear your infirmary before the borders open, so there's room when it matters.",
          "Heal in batches of about 30 minutes and ask for help on each. Alliance help is quickest on small batches.",
          "Afterwards, Field Triage brings back part of what you lost: 30% to start, up to 50% more from alliance members' help, and 10% from an item. Each player can help 20 times and be helped 50 times, so ask in chat.",
        ]} />
      </Section>

      {dates && (
        <Section title="Messages to send" description="Ready to paste into alliance chat. New accounts in our kingdom can be scouts, so keep who's leading what out of kingdom chat.">
          <ul>
            {battleMessages(dates, startsAt).map((m) => (
              <li key={m.title} className="flex items-start gap-4 border-t border-grid py-3 first:border-t-0">
                <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{m.title}</h3><p className="mt-0.5 text-[13px] text-muted-foreground">{m.text}</p></div>
                <CopyButton text={m.text} className="h-9 px-3" />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="mb-4 text-xs text-muted-foreground">
        Rules, heroes and troop mixes come from community guides (
        <a className="underline underline-offset-2" href="https://kingshotmastery.com/guides/kingshot-kingdom-of-power-guide" target="_blank" rel="noreferrer">KvK</a>,{" "}
        <a className="underline underline-offset-2" href="https://kingshotmastery.com/guides/kingshot-castle-battle-guide" target="_blank" rel="noreferrer">castle battle</a>,{" "}
        <a className="underline underline-offset-2" href="https://heaven-guardian.com/kingshot-kingdom-of-power-guide/" target="_blank" rel="noreferrer">a second KvK guide</a>
        ), not the game itself. Where they disagree with the event page in the game, trust the game.
      </p>
    </>
  );
}
