import Link from "next/link";
import { tabHref } from "@/lib/alliance-ref";
import { Empty, Note, Section } from "@/components/kit";
import { MembersTable } from "@/components/MembersTable";
import { DepartedTable } from "@/components/DepartedTable";
import { DayPicker } from "@/components/DayPicker";
import { loadDashboard, type TabProps } from "./AllianceTabPage";

const LINK = "underline underline-offset-2 hover:text-foreground";

/** The full roster, today or as it stood at the end of any tracked day, and who left recently. */
export async function MembersTab({ alliance, d, sp }: TabProps) {
  const days = d.series.map((s) => s.date);
  const latest = days.at(-1)!;
  const on = typeof sp.on === "string" && days.includes(sp.on) && sp.on !== latest ? sp.on : null;
  const shown = on ? await loadDashboard(alliance, on) : d;
  const stem = (alliance.kind === "tracked" ? alliance.tag : (d.abbr ?? String(alliance.aid))).replace(/[^\w-]/g, "");

  return (
    <>
      <Section
        title={on ? `Members on ${on}` : "Members"}
        flush
        action={days.length > 1 && <DayPicker days={days} value={on ?? latest} label="Roster on" />}
        description={on
          ? <>The roster at the end of that day, with growth measured back from it. Activity columns only cover today.</>
          : <>Tap a column to sort. Pick an earlier day to see the roster as it was.</>}
      >
        {shown ? <MembersTable members={shown.members} fileStem={`${stem}-${on ?? latest}`} />
          : <Empty>No roster stored for that day.</Empty>}
      </Section>

      {!on && (
        <Section title="Left in the last 30 days" flush
          description={<>Everyone who has come and gone since tracking began is in <Link href={`${tabHref(alliance, "changes")}?type=roster`} className={LINK}>Changes</Link>.</>}>
          <DepartedTable left={d.left} />
        </Section>
      )}
      {on && <Note>Showing a past roster. <Link href={tabHref(alliance, "members")} className={LINK}>Back to today</Link>.</Note>}
    </>
  );
}
