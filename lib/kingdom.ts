// Kingdom-wide alliance standings over time, from the top-30 board stored with each home-alliance snapshot.
import { db, type BoardRow, type SnapshotRow } from "./db.ts";
import { ALLIANCES, HOME, KID } from "./config.ts";
import { dayKey } from "./days.ts";

const DAY = 86_400_000;

export type KingdomAlliance = {
  aid: number; rank: number | null; rankWas: number | null; abbr: string; name: string | null;
  power: number | null; d1: number | null; d7: number | null; pct7: number | null;
  share: number | null;          // % of the top-30's combined power
  vsHome: number | null;         // power minus the home alliance's power
  series: [string, number | null][];
  home: boolean; tracked: boolean;
};

export type Kingdom = {
  kid: number; takenAt: string; days: number; base1: string | null; base7: string | null;
  total: number; total7: number | null; alliances: KingdomAlliance[];
};

export async function getKingdom(): Promise<Kingdom | null> {
  const pool = await db();
  const { rows: snapRows } = await pool.query<SnapshotRow>(
    "SELECT * FROM roster.snapshots WHERE tag = $1 ORDER BY taken_at", [HOME.tag]);
  const byDay = new Map<string, SnapshotRow>();
  for (const s of snapRows) byDay.set(dayKey(s.taken_at), s); // last snapshot of each tracking day
  const snaps = [...byDay.values()];
  if (!snaps.length) return null;

  const { rows } = await pool.query<BoardRow>(
    "SELECT * FROM roster.kingdom_alliances WHERE snapshot_id = ANY($1::bigint[])", [snaps.map((s) => s.id)]);
  const bySnap = new Map<number, Map<number, BoardRow>>();
  for (const r of rows) {
    if (!bySnap.has(r.snapshot_id)) bySnap.set(r.snapshot_id, new Map());
    bySnap.get(r.snapshot_id)!.set(r.aid, r);
  }
  const withBoard = snaps.filter((s) => bySnap.get(s.id)?.size);
  if (!withBoard.length) return null;

  const latest = withBoard.at(-1)!;
  const now = Date.parse(latest.taken_at);
  const baseline = (days: number) => {
    const cutoff = now - days * DAY + DAY / 2;
    const found = withBoard.filter((s) => s !== latest && Date.parse(s.taken_at) <= cutoff).at(-1);
    return found ?? (withBoard.length > 1 ? withBoard[0] : null);
  };
  const [b1, b7] = [baseline(1), baseline(7)];
  const cur = bySnap.get(latest.id)!;
  const at = (s: SnapshotRow | null, aid: number) => (s ? bySnap.get(s.id)?.get(aid) ?? null : null);
  const diff = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null ? a - b : null);

  const total = [...cur.values()].reduce((n, r) => n + (r.score ?? 0), 0);
  const total7 = b7 ? [...bySnap.get(b7.id)!.values()].reduce((n, r) => n + (r.score ?? 0), 0) : null;
  const homePower = [...cur.values()].find((r) => r.aid === HOME.aid)?.score ?? null;

  const alliances = [...cur.values()].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).map((r): KingdomAlliance => {
    const tracked = ALLIANCES.find((a) => a.aid === r.aid);
    const old7 = at(b7, r.aid);
    const d7 = diff(r.score, old7?.score);
    return {
      aid: r.aid, rank: r.rank, rankWas: old7?.rank ?? null, abbr: tracked?.tag ?? r.abbr ?? "?", name: r.name,
      power: r.score, d1: diff(r.score, at(b1, r.aid)?.score), d7,
      pct7: d7 != null && old7?.score ? (d7 / old7.score) * 100 : null,
      share: r.score != null && total ? (r.score / total) * 100 : null,
      vsHome: r.aid === HOME.aid ? null : diff(r.score, homePower),
      series: withBoard.map((s) => [dayKey(s.taken_at), at(s, r.aid)?.score ?? null]),
      home: r.aid === HOME.aid, tracked: !!tracked,
    };
  });

  return {
    kid: KID, takenAt: latest.taken_at, days: Math.round((now - Date.parse(withBoard[0].taken_at)) / DAY),
    base1: b1 ? dayKey(b1.taken_at) : null, base7: b7 ? dayKey(b7.taken_at) : null,
    total, total7, alliances,
  };
}
