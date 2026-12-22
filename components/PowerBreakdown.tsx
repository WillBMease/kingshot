// What power is made of: one player's parts (player page), and an alliance's totals plus where each
// member's growth came from (Growth tab). Data: lib/power.ts.
import { fmt } from "@/lib/format";
import { movers, partTotals, type PowerView } from "@/lib/powerParts";
import { cn } from "@/lib/utils";
import { Delta } from "./Delta";
import { Empty, Section } from "./kit";
import { MemberLink } from "./Avatar";
import { ShowMore } from "./ShowMore";
import { EDGE, NUM, ShareBar, TH } from "./table-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const PENDING = "Collected once a day with the full profiles; it shows here after the next daily run.";

function PartsTable({ rows, days }: {
  rows: { key: string; label: string; value: number; share: number; change: number | null; rank?: number | null }[]; days: number | null;
}) {
  const ranked = rows.some((r) => r.rank != null);
  return (
    <Table className={EDGE}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={TH}>Part</TableHead>
          <TableHead className={cn(TH, "hidden sm:table-cell")}>Share</TableHead>
          <TableHead className={cn(TH, NUM)}>Power</TableHead>
          <TableHead className={cn(TH, NUM)}>{days ? `${days}d change` : "Change"}</TableHead>
          {ranked && <TableHead className={cn(TH, NUM)} title="Rank in the kingdom">Rank</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.key}>
            <TableCell>{r.label}</TableCell>
            <TableCell className="hidden w-2/5 sm:table-cell"><ShareBar fraction={r.share}>{(r.share * 100).toFixed(1)}%</ShareBar></TableCell>
            <TableCell className={NUM}>{r.value ? fmt(r.value) : "–"}</TableCell>
            <TableCell className={NUM}><Delta value={r.change} /></TableCell>
            {ranked && <TableCell className={NUM}>{r.rank != null ? `#${r.rank.toLocaleString()}` : "–"}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const biggestFirst = <T extends { value: number }>(xs: T[]) => [...xs].sort((a, b) => b.value - a.value);

export function MemberPower({ v, expected }: { v: PowerView | null; expected: boolean }) {
  if (!v) return expected ? <Section title="Power breakdown"><p className="text-muted-foreground">{PENDING}</p></Section> : null;
  const top = movers(v);
  const rows = partTotals([v]).map((p, i) => ({ ...p, rank: v.now.ranks[i] }));
  return (
    <Section title="Power breakdown" flush description={<>
      Measured {v.now.day}.{" "}
      {v.since == null ? "Changes show after a second daily reading."
        : top.length ? <>Since {v.since}: {top.map((m, i) => <span key={m.label}>{i > 0 && ", "}{m.label.toLowerCase()} <Delta value={m.change} /></span>)}.</>
        : <>Nothing changed since {v.since}.</>}
    </>}>
      <PartsTable rows={biggestFirst(rows)} days={v.days} />
    </Section>
  );
}

export function AlliancePower({ views, members }: {
  views: PowerView[]; members: { uid: number; name: string; avatar: string | null }[];
}) {
  if (!views.length) return <Section title="What the power is made of"><Empty>{PENDING}</Empty></Section>;
  const who = new Map(members.map((m) => [m.uid, m]));
  const compared = views.filter((v) => v.change && who.has(v.uid)).sort((a, b) => b.gained! - a.gained!);
  // Members can have different gaps (someone new, a missed day); the header shows the usual one.
  const gaps = compared.map((v) => v.days!).sort((a, b) => a - b);
  const days = gaps.length ? gaps[gaps.length >> 1] : null;
  return (
    <>
      <Section title="What the power is made of" flush
        description={<>Total of {views.length} members{views.length < members.length && ` of ${members.length}`}.{" "}
          {compared.length ? `Change covers the ${compared.length} with an earlier reading.` : "Changes show after a second daily reading."}</>}>
        <PartsTable rows={biggestFirst(partTotals(views))} days={days} />
      </Section>
      {compared.length > 0 && (
        <Section title="Where the growth came from" flush
          description="Each member's gain and the parts that moved most. A big drop in troops usually means losses in a fight.">
          <ShowMore rows={compared.length} noun="members">
            <Table className={EDGE}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={TH}>Member</TableHead>
                  <TableHead className={cn(TH, NUM)}>{days}d change</TableHead>
                  <TableHead className={TH}>Mostly from</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {compared.map((v) => {
                  const m = who.get(v.uid)!;
                  return (
                    <TableRow key={v.uid}>
                      <TableCell><MemberLink uid={v.uid} name={m.name} avatar={m.avatar} sub={v.days !== days ? `over ${v.days}d` : undefined} /></TableCell>
                      <TableCell className={NUM}><Delta value={v.gained} /></TableCell>
                      <TableCell className="text-[13px] whitespace-normal">
                        {movers(v).map((x) => <span key={x.label} className="mr-3 inline-block">{x.label} <Delta value={x.change} /></span>)}
                        {v.change!.every((c) => c === 0) && <span className="text-muted-foreground">no change</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </ShowMore>
        </Section>
      )}
    </>
  );
}
