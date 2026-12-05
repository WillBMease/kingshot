import type { MemberProfile } from "@/lib/readiness";
import { avatarSrc, fmt } from "@/lib/format";
import { gearSummary, troopLabel, type TroopType } from "@/lib/profile";
import { HeroCard } from "./HeroCard";
import { dayKey } from "@/lib/days";
import { Avatar } from "./Avatar";

const troop = (t: TroopType | null) =>
  !t ? "–" : t.truegold ? `Truegold ${t.tgLevel ?? ""}`.trim() : `Tier ${t.tier ?? "?"}`;

export function MemberProfileSections({ p }: { p: MemberProfile }) {
  const g = gearSummary(p.heroes);
  return (
    <>
      <section className="panel">
        <h2>Arena defense heroes</h2>
        <p className="sub panel-note">
          {g.red} of {g.pieces} gear pieces are Red · average enhancement +{g.avgEnh?.toFixed(0) ?? "–"} ·
          average mastery {g.avgRefine?.toFixed(1) ?? "–"} · average exclusive Lv {g.avgExcl?.toFixed(1) ?? "–"}
        </p>
        <div className="heroes">
          {p.heroes.map((h) => <HeroCard key={h.id} h={h} />)}
        </div>
      </section>

      <div className="cols">
        <section className="panel">
          <h2>Kingdom leaderboards</h2>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Board</th><th className="num">Value</th><th className="num">Kingdom rank</th><th className="num">Change</th></tr></thead>
              <tbody>
                {p.boards.map((b) => (
                  <tr key={b.type}>
                    <td>{b.name}</td>
                    <td className="num">{b.label ?? fmt(b.value)}</td>
                    <td className="num">{b.rank ? `#${b.rank}` : "–"}</td>
                    <td className="num">
                      {b.was != null && b.rank != null && b.was !== b.rank
                        ? <span className={b.rank < b.was ? "up" : "down"}>{b.rank < b.was ? "▲" : "▼"} {Math.abs(b.was - b.rank)}</span>
                        : <span className="zero">–</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <h2>Troops &amp; governor</h2>
          <dl className="facts">
            <div><dt>Best troops</dt><dd>{troopLabel(p.troops)}</dd></div>
            <div><dt>Infantry</dt><dd>{troop(p.troops?.infantry ?? null)}</dd></div>
            <div><dt>Cavalry</dt><dd>{troop(p.troops?.cavalry ?? null)}</dd></div>
            <div><dt>Archers</dt><dd>{troop(p.troops?.archer ?? null)}</dd></div>
            <div><dt>VIP</dt><dd>{p.vip ?? "–"}</dd></div>
            <div><dt>City</dt><dd>{p.coords ? `X ${p.coords[0]}, Y ${p.coords[1]}` : "–"}</dd></div>
          </dl>
          <h3 className="subhead">Governor gear</h3>
          {p.govGearHidden || !p.govGear ? (
            <p className="zero">This player hides their governor gear in game.</p>
          ) : (
            <table>
              <thead><tr><th>Slot</th><th>Piece</th><th>Tier</th><th className="num">Stars</th><th className="num">Level</th><th className="num">Score</th></tr></thead>
              <tbody>
                {p.govGear.map((i) => (
                  <tr key={i.slot}>
                    <td>{i.slot}</td>
                    <td><span className="with-avatar member-link"><Avatar src={avatarSrc(i.icon)} name={i.name} size={22} />{i.name}</span></td>
                    <td>{i.tier ?? "–"}</td>
                    <td className="num">{i.star ?? "–"}</td>
                    <td className="num">{i.level ?? "–"}</td>
                    <td className="num">{fmt(i.score)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="panel">
        <h2>Hero upgrades since tracking started</h2>
        {p.changes.length ? (
          <div className="tablewrap">
            <table>
              <thead><tr><th>Hero</th><th>What</th><th className="num">From</th><th className="num">To</th></tr></thead>
              <tbody>
                {p.changes.map((c, i) => (
                  <tr key={i}><td>{c.hero}</td><td>{c.what}</td><td className="num">{c.from}</td><td className="num">{c.to}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="zero">
            No hero, skill or gear changes since profiles were first tracked ({dayKey(p.firstAt)}).
            Upgrades show up here as they happen.
          </p>
        )}
      </section>
    </>
  );
}
