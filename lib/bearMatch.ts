// Match names read off an in-game board (Bear Trap) to members, by uid.
// Order of preference, each step only among names not yet settled:
//   current  the name a member has in the latest roster
//   former   any name a member has had in the alliance (latest holder wins)
//   fuzzy    loose key (no case, spaces, accents, punctuation, "Arizona" prefix) equal, or one key
//            containing the other (4+ characters), when exactly one current member fits
// A uid is used at most once per board.

export type Candidate = { uid: number; name: string; current: boolean; inAlliance: boolean; lastAt: string };
export type Match = { uid: number; by: "current" | "former" | "fuzzy" } | null;

const PREFIXES = ["arizona"];

/** Case-, accent-, space- and punctuation-insensitive key. */
export function nameKey(s: string): string {
  return s.normalize("NFKD").replace(/\p{M}/gu, "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Key with a known decoration prefix removed ("ArizonaKuga" → "kuga"). */
export function looseKey(s: string): string {
  let k = nameKey(s);
  for (const p of PREFIXES) if (k.startsWith(p) && k.length > p.length + 1) k = k.slice(p.length);
  return k;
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
  pass("current", (n) => byNewest.find((c) => c.current && nameKey(c.name) === nameKey(n)));
  pass("former", (n) => byNewest.find((c) => !used.has(c.uid) && (c.name === n || nameKey(c.name) === nameKey(n))));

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
  pass("fuzzy", (n) => unique((c) => looseKey(c.name) === looseKey(n)));
  pass("fuzzy", (n) => {
    const k = looseKey(n);
    if (k.length < 4) return undefined;
    return unique((c) => { const ck = looseKey(c.name); return ck.length >= 4 && (ck.includes(k) || k.includes(ck)); });
  });
  return out;
}
