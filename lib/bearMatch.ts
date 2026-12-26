// Match names read off an in-game board (Bear Trap) to members, by uid.
// Order of preference, each step only among names not yet settled:
//   current  the name a member has in the latest roster
//   former   any name a member has had in the alliance (latest holder wins)
//   fuzzy    loose key (no case, spaces, accents, punctuation, "Arizona" prefix) equal, or one key
//            containing the other (4+ characters), or one key a few letters off the other, when
//            exactly one current member fits
// A uid is used at most once per board.

export type Candidate = { uid: number; name: string; current: boolean; inAlliance: boolean; lastAt: string; reading?: boolean }; // reading: a screenshot reading, not a real name
export type Match = { uid: number; by: "current" | "former" | "fuzzy" } | null;

const PREFIXES = ["arizona"];

/** Case-, accent-, space- and punctuation-insensitive key. */
export function nameKey(s: string): string {
  return s.normalize("NFKD").replace(/\p{M}/gu, "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

// Names made only of symbols have an empty key, which must not equal another empty one.
const sameKey = (a: string, b: string) => nameKey(a) !== "" && nameKey(a) === nameKey(b);

/** Key with a known decoration prefix removed ("ArizonaKuga" → "kuga"). */
export function looseKey(s: string): string {
  let k = nameKey(s);
  for (const p of PREFIXES) if (k.startsWith(p) && k.length > p.length + 1) k = k.slice(p.length);
  return k;
}

/** Letters to change, add or drop to get from one string to the other. */
export function distance(a: string, b: string): number {
  const x = [...a], y = [...b];
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    row = next;
  }
  return row[y.length];
}

/** Current members whose name is closest to a reading, best first, for the person checking it. */
export function guesses(name: string, candidates: Candidate[], taken: Set<number>, n = 3): number[] {
  const k = looseKey(name);
  if (k.length < 2) return [];
  const best = new Map<number, number>();
  for (const c of candidates) {
    if (!c.inAlliance || taken.has(c.uid)) continue;
    const ck = looseKey(c.name);
    if (!ck) continue;
    const off = distance(k, ck) / Math.max(k.length, ck.length);
    if (off < (best.get(c.uid) ?? 0.7)) best.set(c.uid, off);
  }
  return [...best].sort((a, b) => a[1] - b[1]).slice(0, n).map(([uid]) => uid);
}

export function matchNames(names: string[], candidates: Candidate[]): Match[] {
  const out: Match[] = names.map(() => null);
  const used = new Set<number>();
  const byNewest = [...candidates].sort((a, b) => b.lastAt.localeCompare(a.lastAt));

  const pass = (by: NonNullable<Match>["by"], pick: (name: string) => Candidate | undefined) => {
    names.forEach((name, i) => {
      if (out[i]) return;
      const c = pick(name);
      if (c && !used.has(c.uid)) { out[i] = { uid: c.uid, by }; used.add(c.uid); }
    });
  };

  // Exact name first (the board shows the name at the time, which is usually the current one).
  pass("current", (n) => byNewest.find((c) => c.current && c.name === n));
  pass("current", (n) => byNewest.find((c) => c.current && sameKey(c.name, n)));
  pass("former", (n) => byNewest.find((c) => !used.has(c.uid) && (c.name === n || sameKey(c.name, n))));

  // Loose: only among members still in the alliance, and only when one member fits.
  const pool = () => {
    const seen = new Map<number, Candidate[]>();
    for (const c of byNewest) if (c.inAlliance && !used.has(c.uid)) seen.set(c.uid, [...(seen.get(c.uid) ?? []), c]);
    return seen;
  };
  const unique = (fits: (c: Candidate) => boolean) => {
    const hits = [...pool().values()].filter((cs) => cs.some(fits));
    return hits.length === 1 ? hits[0][0] : undefined;
  };
  pass("fuzzy", (n) => looseKey(n) ? unique((c) => looseKey(c.name) === looseKey(n)) : undefined);
  pass("fuzzy", (n) => {
    const k = looseKey(n);
    if (k.length < 4) return undefined;
    return unique((c) => { const ck = looseKey(c.name); return ck.length >= 4 && (ck.includes(k) || k.includes(ck)); });
  });
  // A few letters misread: the closest member, if clearly closer than the next one.
  pass("fuzzy", (n) => {
    const k = looseKey(n);
    if (k.length < 4) return undefined;
    const near = [...pool().values()]
      .map((cs) => ({ c: cs[0], off: Math.min(...cs.map((c) => distance(k, looseKey(c.name)))) }))
      .sort((a, b) => a.off - b.off);
    return near.length && near[0].off <= Math.max(1, Math.floor(k.length / 4)) && (near.length < 2 || near[1].off > near[0].off)
      ? near[0].c : undefined;
  });
  return out;
}
