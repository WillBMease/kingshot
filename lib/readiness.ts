// Views over full member profiles: alliance combat readiness and one member's heroes/gear history.
import { cacheLife } from "next/cache";
import { DATA_CACHE } from "./cache.ts";
import { charmSummary } from "./govGear.ts";
import { calibrate, estimateGov, gearStep, stepLabel, type GovCalibration, type GovEstimate } from "./govEstimate.ts";
import { db, type ProfileRow } from "./db.ts";
import { auditHero, auditLineup, type GearAudit } from "./gearFocus.ts";
import { dayKey } from "./days.ts";
import { avatarSrc } from "./format.ts";
import {
  bestTroop, gearSummary, troopLabel, troopScore, unpackRanks,
  type GovGearItem, type Hero, type Leaderboard, type Ranks, type Troops,
} from "./profile.ts";

type Blob = { hash: string; data: unknown };

export async function blobs(hashes: (string | null)[]): Promise<Map<string, unknown>> {
  const want = [...new Set(hashes.filter((h): h is string => !!h))];
  if (!want.length) return new Map();
  const { rows } = await (await db()).query<Blob>("SELECT hash, data FROM roster.profile_blobs WHERE hash = ANY($1::text[])", [want]);
  return new Map(rows.map((r) => [r.hash, r.data]));
}

/** Leaderboard names by type (stored once, see roster.board_names). */
async function boardNames(): Promise<Map<number, string>> {
  const { rows } = await (await db()).query<{ type: number; name: string }>("SELECT type, name FROM roster.board_names");
  return new Map(rows.map((r) => [r.type, r.name]));
}

/** What a profile row holds, from either storage layout. */
export type ProfileParts = {
  heroes: Hero[]; gear: GovGearItem[] | null; troops: Troops | null; ranks: Ranks | null;
  heroKey: string | null; // equal when the lineup is unchanged
};

/** Heroes, gear, troops and ranks for each profile row (troops blob and rank arrays, or the old JSON columns). */
export async function profileParts(rows: ProfileRow[]): Promise<ProfileParts[]> {
  const [data, names] = await Promise.all([
    blobs(rows.flatMap((r) => [r.heroes_hash, r.gov_gear_hash, r.troops_hash])),
    rows.some((r) => r.board_types?.length) ? boardNames() : Promise.resolve(new Map<number, string>()),
  ]);
  return rows.map((r) => ({
    heroes: ((r.heroes_hash && data.get(r.heroes_hash)) || []) as Hero[],
    gear: r.gov_gear_hash ? ((data.get(r.gov_gear_hash) as GovGearItem[] | undefined) ?? null) : null,
    troops: r.troops_hash ? ((data.get(r.troops_hash) as Troops | undefined) ?? null) : r.troops,
    ranks: unpackRanks(r, names) ?? r.ranks,
    heroKey: r.heroes_hash,
  }));
}

export type ReadinessRow = {
  uid: number; name: string; avatar: string | null; power: number | null; rank: number | null;
  vip: number | null; troops: Troops | null; troop: string; troopScore: number;
  heroes: { name: string; icon: string | null; level: number | null; stars: number | null; excl: number | null }[];
  red: number; pieces: number; avgEnh: number | null; avgRefine: number | null; avgExcl: number | null;
  govGearHidden: boolean | null; govGearScore: number | null; charmAvg: number | null;
  govStep: number | null; govStepLabel: string | null; // actual, or estimated from Molten Fort when hidden
  charmEst: boolean; gearEst: boolean;                   // true when the value above is an estimate
  gearSeen: string | null;                               // hidden now: when the gear shown was last visible
  powerRank: number | null; killsRank: number | null;
  gear: GearAudit;
  gearHeroes: Hero[]; // heroes with an off piece ahead of a focus piece, for the gear focus view
};

export type Readiness = {
  takenAt: string;
  rows: ReadinessRow[];
  heroUsage: { name: string; icon: string | null; count: number; avgExcl: number; avgEnh: number }[];
  troopTiers: { label: string; count: number }[];
  topSpots: { board: string; top10: number; top50: number; top100: number; best: { name: string; rank: number } | null }[];
  coverage: { profiled: number; members: number; gearVisible: number };
};


/** Trial → gear/charm fit from every player who shows their gear (latest profile in the last 14 days, any alliance). */
export async function govCalibration(): Promise<GovCalibration> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const { rows } = await (await db()).query<ProfileRow>(
    `SELECT DISTINCT ON (p.uid) p.* FROM roster.all_profiles p
     WHERE p.gov_gear_hash IS NOT NULL AND p.taken_at > now() - interval '14 days'
     ORDER BY p.uid, p.taken_at DESC`);
  const parts = await profileParts(rows);
  const cal = calibrate(parts.map((p) => ({ boards: p.ranks?.boards, items: p.gear ?? [] })));
  return cal;
}

/** Each player's most recent governor gear from a snapshot where it was visible, and when that was. */
export async function lastSeenGear(uids: number[]): Promise<Map<number, { items: GovGearItem[]; at: string }>> {
  if (!uids.length) return new Map();
  const { rows } = await (await db()).query<{ uid: number; gov_gear_hash: string; taken_at: string }>(
    `SELECT DISTINCT ON (p.uid) p.uid, p.gov_gear_hash, p.taken_at FROM roster.all_profiles p
     WHERE p.uid = ANY($1::bigint[]) AND p.gov_gear_hash IS NOT NULL ORDER BY p.uid, p.taken_at DESC`, [uids]);
  const data = await blobs(rows.map((r) => r.gov_gear_hash));
  return new Map(rows.flatMap((r) => {
    const items = data.get(r.gov_gear_hash) as GovGearItem[] | undefined;
    return items?.length ? [[r.uid, { items, at: r.taken_at }]] : [];
  }));
}

/** Gear step and charm level: real when visible, estimated from Mystic Trials when hidden. */
function govFields(gear: GovGearItem[] | null, seenAt: string | null, est: GovEstimate | null, cal: GovCalibration) {
  const step = gear ? gearStep(gear) : null;
  if (step != null) return {
    govStep: step, govStepLabel: stepLabel(step, cal.ladder), gearEst: false, gearSeen: seenAt,
    charmAvg: charmSummary(gear)?.avg ?? null, charmEst: false,
  };
  return {
    govStep: est?.gear?.value ?? null, govStepLabel: est?.gear?.label ?? null, gearEst: !!est?.gear, gearSeen: null,
    charmAvg: est?.charm?.value ?? null, charmEst: !!est?.charm,
  };
}

/**
 * Combat-readiness view of an alliance's latest snapshot that has full profiles: one of ours by tag,
 * or another alliance (our kingdom's top alliances, a KvK opponent's) by aid.
 */
export async function getReadiness(who: string | { aid: number }): Promise<Readiness | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  const pool = await db();
  const [snaps, profiles, members_] = typeof who === "string"
    ? ["roster.snapshots", "roster.member_profiles", "roster.member_snapshots"]
    : ["roster.watch_snapshots", "roster.watch_profiles", "roster.watch_members"];
  const { rows: [snap] } = await pool.query<{ id: number; taken_at: string }>(
    `SELECT s.id, s.taken_at FROM ${snaps} s WHERE ${typeof who === "string" ? "s.tag" : "s.aid"} = $1
       AND EXISTS (SELECT 1 FROM ${profiles} p WHERE p.snapshot_id = s.id)
     ORDER BY s.taken_at DESC LIMIT 1`, [typeof who === "string" ? who : who.aid]);
  if (!snap) return null;
  const { rows } = await pool.query<ProfileRow & { nick_name: string | null; power: number | null; alliance_rank: number | null; avatar_url: string | null }>(
    `SELECT p.*, m.nick_name, m.power, m.alliance_rank, COALESCE(av.avatar_url, m.avatar_url) AS avatar_url
     FROM ${profiles} p JOIN ${members_} m USING (snapshot_id, uid)
     LEFT JOIN roster.avatars av ON av.uid = p.uid
     WHERE p.snapshot_id = $1`, [snap.id]);
  const { rows: [{ n: members }] } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ${members_} WHERE snapshot_id = $1`, [snap.id]);
  const [parts, cal, seen] = await Promise.all([
    profileParts(rows), govCalibration(), lastSeenGear(rows.filter((r) => r.gov_gear_hidden).map((r) => r.uid)),
  ]);

  const board = (i: number, name: string) => parts[i].ranks?.boards.find((b) => b.name === name)?.rank ?? null;
  const out: ReadinessRow[] = rows.map((r, i) => {
    const { heroes, gear, troops } = parts[i];
    const g = gearSummary(heroes);
    return {
      uid: r.uid, name: r.nick_name ?? String(r.uid), avatar: avatarSrc(r.avatar_url), power: r.power, rank: r.alliance_rank,
      vip: r.vip, troops, troop: troopLabel(troops), troopScore: troopScore(bestTroop(troops)),
      heroes: heroes.map((h) => ({ name: h.name, icon: avatarSrc(h.icon), level: h.level, stars: h.stars, excl: h.excl?.level ?? null })),
      red: g.red, pieces: g.pieces, avgEnh: g.avgEnh, avgRefine: g.avgRefine, avgExcl: g.avgExcl,
      govGearHidden: r.gov_gear_hidden, govGearScore: gear ? gear.reduce((a, i) => a + (i.score ?? 0), 0) : null,
      ...(() => {
        const old = r.gov_gear_hidden ? seen.get(r.uid) : undefined;
        return govFields(gear ?? old?.items ?? null, old?.at ?? null, r.gov_gear_hidden && !old ? estimateGov(cal, parts[i].ranks?.boards) : null, cal);
      })(),
      powerRank: board(i, "Personal Power"), killsRank: board(i, "Kill Count"),
      gear: auditLineup(heroes),
      gearHeroes: heroes.filter((h) => auditHero(h)?.issues.length),
    };
  });

  // Which heroes the alliance fields in arena defense, and how developed they are.
  const usage = new Map<string, { icon: string | null; count: number; excl: number[]; enh: number[] }>();
  for (const p of parts) {
    for (const h of p.heroes) {
      const u = usage.get(h.name) ?? { icon: avatarSrc(h.icon), count: 0, excl: [], enh: [] };
      u.count++;
      u.excl.push(h.excl?.level ?? 0);
      u.enh.push(...h.gear.map((p) => p.enh ?? 0));
      usage.set(h.name, u);
    }
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const heroUsage = [...usage.entries()]
    .map(([name, u]) => ({ name, icon: u.icon, count: u.count, avgExcl: avg(u.excl), avgEnh: avg(u.enh) }))
    .sort((a, b) => b.count - a.count || b.avgExcl - a.avgExcl);

  const tiers = new Map<string, { count: number; score: number }>();
  for (const r of out) {
    const t = tiers.get(r.troop) ?? { count: 0, score: r.troopScore };
    t.count++;
    tiers.set(r.troop, t);
  }
  const troopTiers = [...tiers.entries()].sort((a, b) => b[1].score - a[1].score).map(([label, t]) => ({ label, count: t.count }));

  // How many members sit in the kingdom's top 10/50/100 on each leaderboard.
  const allBoards = [...new Set(parts.flatMap((p) => p.ranks?.boards.map((b) => b.name) ?? []))];
  const topSpots = allBoards.map((name) => {
    const ranked = out.map((m, i) => ({ name: m.name, rank: board(i, name) }))
      .filter((x): x is { name: string; rank: number } => x.rank != null && x.rank > 0)
      .sort((a, b) => a.rank - b.rank);
    return {
      board: name,
      top10: ranked.filter((x) => x.rank <= 10).length,
      top50: ranked.filter((x) => x.rank <= 50).length,
      top100: ranked.filter((x) => x.rank <= 100).length,
      best: ranked[0] ?? null,
    };
  });

  return {
    takenAt: snap.taken_at, rows: out, heroUsage, troopTiers, topSpots,
    coverage: { profiled: rows.length, members, gearVisible: rows.filter((r) => r.gov_gear_hidden === false).length },
  };
}

export type HeroChange = { hero: string; what: string; from: string; to: string };
export type MemberProfile = {
  takenAt: string; firstAt: string;
  tag: string | null; // our alliance's tag, or null for a profile taken in another alliance
  abbr: string | null; kid: number | null;
  uid: number; vip: number | null; troops: Troops | null; coords: [number, number] | null;
  shieldUntil: string | null; // as of takenAt
  heroes: Hero[]; govGear: GovGearItem[] | null; govGearHidden: boolean | null;
  govEstimate: GovEstimate | null; // from Mystic Trials, when the gear is hidden
  govGearSeen: string | null;      // hidden now, but govGear is from when it was last visible (this date)
  boards: (Leaderboard & { was: number | null })[];
  changes: HeroChange[];
};

/** Every hero, skill and gear change between two hero lineups. */
export function heroDiff(oldHeroes: Hero[], heroes: Hero[]): HeroChange[] {
  const changes: HeroChange[] = [];
  for (const h of heroes) {
    const o = oldHeroes.find((x) => x.id === h.id);
    if (!o) { changes.push({ hero: h.name, what: "Added to lineup", from: "–", to: `Lv ${h.level}` }); continue; }
    const cmp = (what: string, a: unknown, b: unknown, f = (v: unknown) => String(v ?? "–")) => {
      if (a !== b) changes.push({ hero: h.name, what, from: f(a), to: f(b) });
    };
    cmp("Level", o.level, h.level);
    cmp("Stars", o.stars, h.stars);
    cmp("Exclusive gear", o.excl?.level, h.excl?.level, (v) => (v == null ? "–" : `Lv ${v}`));
    for (const p of h.gear) {
      const op = o.gear.find((x) => x.slot === p.slot);
      cmp(`${p.slot} enhancement`, op?.enh, p.enh, (v) => (v == null ? "–" : `+${v}`));
      cmp(`${p.slot} mastery`, op?.refine, p.refine);
    }
    h.skills.forEach((lv, i) => cmp(`Skill ${i + 1}`, o.skills[i], lv));
  }
  for (const o of oldHeroes) if (!heroes.some((h) => h.id === o.id))
    changes.push({ hero: o.name, what: "Removed from lineup", from: `Lv ${o.level}`, to: "–" });
  return changes;
}

/** Latest full profile for a member, plus what changed in their heroes since tracking began. */
export async function getMemberProfile(uid: number): Promise<MemberProfile | null> {
  "use cache: remote";
  cacheLife(DATA_CACHE);
  if (!Number.isSafeInteger(uid)) return null;
  const { rows } = await (await db()).query<ProfileRow & { taken_at: string; tag: string | null; abbr: string | null; kid: number | null }>(
    `SELECT * FROM roster.all_profiles WHERE uid = $1 ORDER BY taken_at`, [uid]);
  if (!rows.length) return null;
  const first = rows[0], last = rows[rows.length - 1];
  const [p0, p1] = await profileParts([first, last]);
  const heroes = p1.heroes;

  // Hidden now but captured before: show the last gear we saw rather than an estimate.
  const seen = !p1.gear && last.gov_gear_hidden ? (await lastSeenGear([uid])).get(uid) : undefined;
  const gear = p1.gear ?? seen?.items ?? null;

  const changes = first !== last && p0.heroKey !== p1.heroKey ? heroDiff(p0.heroes, heroes) : [];

  const boards = (p1.ranks?.boards ?? []).map((b) => ({
    ...b, was: first !== last ? p0.ranks?.boards.find((x) => x.type === b.type)?.rank ?? null : null,
  }));

  return {
    takenAt: last.taken_at, firstAt: first.taken_at, tag: last.tag, abbr: last.abbr, kid: last.kid,
    uid, shieldUntil: last.shield_until ? new Date(last.shield_until).toISOString() : null,
    vip: last.vip, troops: p1.troops, coords: last.x != null && last.y != null ? [last.x, last.y] : null,
    heroes, govGear: gear,
    govGearHidden: last.gov_gear_hidden,
    govGearSeen: seen?.at ?? null,
    govEstimate: !gear ? estimateGov(await govCalibration(), p1.ranks?.boards) : null,
    boards, changes,
  };
}

export const trackedSince = (iso: string) => dayKey(iso);

/** Insight cards drawn from full profiles (shown alongside the roster insights). */
export function readinessInsights(r: Readiness): import("./stats.ts").Insight[] {
  const out: import("./stats.ts").Insight[] = [];
  const power = r.topSpots.find((s) => s.board === "Personal Power");
  if (power?.top10)
    out.push({ tone: "good", title: `${power.top10} of the kingdom's top 10 players by power are here`,
      detail: `${power.top50} in the top 50, ${power.top100} in the top 100.` });
  const lowTroops = r.rows.filter((m) => m.troopScore > 0 && m.troopScore < 10).sort((a, b) => a.troopScore - b.troopScore);
  if (lowTroops.length)
    out.push({ tone: "warn", title: `${lowTroops.length} member${lowTroops.length === 1 ? " is" : "s are"} below T10 troops`,
      members: lowTroops.slice(0, 8).map((m) => ({ uid: m.uid, name: m.name, avatar: m.avatar, note: m.troop })) });
  const tg = r.rows.filter((m) => m.troopScore > 10).sort((a, b) => b.troopScore - a.troopScore);
  if (tg.length)
    out.push({ tone: "good", title: `${tg.length} member${tg.length === 1 ? " has" : "s have"} Truegold troops`,
      members: tg.slice(0, 8).map((m) => ({ uid: m.uid, name: m.name, avatar: m.avatar, note: m.troop })) });
  const red = r.rows.filter((m) => m.red > 0).sort((a, b) => b.red - a.red);
  if (red.length) out.push({ tone: "info", title: `${red.length} member${red.length === 1 ? " has" : "s have"} Red hero gear`,
    detail: `${red.reduce((a, m) => a + m.red, 0)} Red pieces across the alliance's defense lineups.`,
    members: red.slice(0, 6).map((m) => ({ uid: m.uid, name: m.name, avatar: m.avatar, note: `${m.red} Red` })) });
  return out;
}
