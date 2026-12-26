// Read a Bear Trap damage board from screenshots. Pure functions plus an OCR engine passed in by the
// caller, so the same code runs in the browser (lib/bearOcr.ts) and in tests.
//
// A board row is a name line ("[IXO]velvetlobsta") with "Damage Points:263,898,882" under it, and a
// rank badge to the left. The viewer's own row is pinned at the bottom in white text; it repeats a row
// from the list, so it's left out.

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }; // RGBA
export type Gray = { data: Uint8ClampedArray; width: number; height: number };   // one byte a pixel
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type OcrLine = { text: string; confidence: number; words: { text: string; bbox: Box }[]; bbox: Box };
export type Ocr = (img: Gray, mode: "text" | "digits") => Promise<OcrLine[]>;

export type ShotRow = { name: string; damage: number; rank: number | null; box: Box; crop?: string };
export type Shot = { rows: ShotRow[]; trap: 1 | 2 | null };

/** Width screenshots are scaled to before reading: phones are tall, tablets fit the board in part of the width. */
export const readWidth = (w: number, h: number) => (h > w * 1.6 ? 1000 : Math.min(w, 1600));

/** Darker-than-its-surroundings as dark on white. Evens out the gold, blue and green top-3 rows. */
export function localContrast({ data, width: w, height: h }: Pixels, r = 18): Gray {
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1)); // summed-area table
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += g[y * w + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; }
  }
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = 255 + (g[y * w + x] - mean) * 4; // clamped to 0–255
    }
  }
  return { data: out, width: w, height: h };
}

/** White lettering (rank badges, the title) as black on white, for one region. */
export function whiteText({ data, width: w, height: h }: Pixels, box: Box, min = 225): Gray {
  const x0 = Math.max(0, Math.round(box.x0)), y0 = Math.max(0, Math.round(box.y0));
  const width = Math.max(1, Math.min(w, Math.round(box.x1)) - x0), height = Math.max(1, Math.min(h, Math.round(box.y1)) - y0);
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = ((y + y0) * w + x + x0) * 4;
    out[y * width + x] = Math.min(data[i], data[i + 1], data[i + 2]) > min ? 0 : 255;
  }
  return { data: out, width, height };
}

/** Share of pixels in the box that are plain white: high only where the lettering itself is white. */
function whiteShare({ data, width: w }: Pixels, b: Box): number {
  let n = 0, white = 0;
  for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) {
    const i = (y * w + x) * 4;
    n++;
    if (Math.min(data[i], data[i + 1], data[i + 2]) >= 245) white++;
  }
  return n ? white / n : 0;
}

/** The damage at the end of a line: thousands groups, where a comma may be read as a dot or a space. */
export function readDamage(text: string): number | null {
  const m = text.match(/(?:^|[:;\s\p{L}])(\d{1,3}(?:[,. ]{1,2}\d{3})+|\d{1,12})[^\d/]{0,2}$/u);
  if (!m) return null;
  const n = Number(m[1].replace(/\D/g, ""));
  return Number.isSafeInteger(n) ? n : null;
}

/** Drop the "[IXO]" in front of a name, including misreadings such as "[IXO)", "[IXOJ]" and "[IXOl". */
export function stripTag(text: string, tag: string): string {
  const s = text.replace(/^[^\p{L}\p{N}[({]+/u, "").trim() || text.trim(); // avatar edges read as "| " and the like
  const close = s.slice(0, tag.length + 4).search(/[\])}]/);
  if (close > 0) return s.slice(close + 1).trim();
  const flat = (x: string) => x.toUpperCase().replace(/0/g, "O").replace(/[1L|!]/g, "I");
  const at = flat(s.slice(0, tag.length + 2)).indexOf(flat(tag));
  if (at < 0) return s;
  const rest = s.slice(at + tag.length);
  return (/^[lI1|!jJ]/.test(rest) ? rest.slice(1) : rest).trim();
}

/** "<label>:<number>", in any language the game is set to. */
const looksLikeDamage = (t: string) => /[:;]|\D{5,}\s?\d/.test(t);

export async function readShot(px: Pixels, tag: string, ocr: Ocr): Promise<Shot> {
  const lines = await ocr(localContrast(px), "text");
  const found: { row: ShotRow; line: OcrLine; nameLine: OcrLine | null }[] = [];
  for (const d of lines) {
    // "<label>:<number>"; the label's own words give the left edge of the text column.
    const digits = readDamage(d.text);
    if (digits == null || !looksLikeDamage(d.text)) continue;
    const label = d.words.findIndex((w) => /\p{L}{3,}/u.test(w.text));
    if (label < 0) continue;
    const left = d.words[label].bbox.x0;
    const height = d.words[label].bbox.y1 - d.words[label].bbox.y0;
    // The name is the nearest line above, starting at the same left edge. Words further left are avatar noise.
    const above = lines
      .filter((l) => l !== d)
      .map((l) => ({ line: l, words: l.words.filter((w) => w.bbox.x0 >= left - height && w.bbox.y1 - w.bbox.y0 < height * 2.2) }))
      .filter((l) => l.words.length > 0)
      .map((l) => ({
        line: l.line, text: l.words.map((w) => w.text).join(" "),
        x0: l.words[0].bbox.x0, x1: Math.max(...l.words.map((w) => w.bbox.x1)),
        y0: Math.min(...l.words.map((w) => w.bbox.y0)), y1: Math.max(...l.words.map((w) => w.bbox.y1)),
      }))
      .filter((l) => l.x0 < left + height && d.words[label].bbox.y0 - l.y0 > height * 0.8 && d.words[label].bbox.y0 - l.y0 < height * 3.5)
      .sort((a, b) => b.y0 - a.y0)[0];
    const top = above?.y0 ?? d.words[label].bbox.y0 - height * 2;
    const box = { x0: left, y0: Math.round(top), x1: Math.max(d.bbox.x1, above?.x1 ?? 0), y1: d.bbox.y1 };
    if (whiteShare(px, { x0: left, y0: d.words[label].bbox.y0, x1: d.bbox.x1, y1: d.bbox.y1 }) > 0.08) continue; // the pinned row
    found.push({ row: { name: above ? stripTag(above.text, tag) : "", damage: digits, rank: null, box }, line: d, nameLine: above?.line ?? null });
  }
  // A name ending in digits can pass for a score: drop lines that are another row's name, and anything
  // off the column the rows share.
  const names = new Set(found.map((f) => f.nameLine));
  const lefts = found.map((f) => f.row.box.x0).sort((a, b) => a - b);
  const column = lefts[lefts.length >> 1];
  const rows = found
    .filter((f) => !names.has(f.line) && Math.abs(f.row.box.x0 - column) < px.width * 0.03)
    .map((f) => f.row)
    .sort((a, b) => a.box.y0 - b.box.y0);
  // The board is sorted, so a last row that beats the one above it is the pinned one.
  if (rows.length > 1 && rows.at(-1)!.damage > rows.at(-2)!.damage) rows.pop();
  if (!rows.length) return { rows, trap: null };

  // Rank badges: read one by one, then trusted only as a run (rank − position agrees on two rows or more).
  const votes = new Map<number, number>();
  const heights = rows.map((r) => r.box.y1 - r.box.y0).sort((a, b) => a - b);
  const u = heights[heights.length >> 1] / 89; // the board's scale: this box is 89px tall when it's 923px wide
  for (const [i, r] of rows.entries()) {
    const mid = (r.box.y0 + r.box.y1) / 2;
    const badge = whiteText(px, { x0: r.box.x0 - 262 * u, x1: r.box.x0 - 162 * u, y0: mid - 38 * u, y1: mid + 38 * u });
    const n = Number((await ocr(badge, "digits")).map((l) => l.text).join("").replace(/\D/g, ""));
    if (n >= 1 && n <= 200) votes.set(n - i, (votes.get(n - i) ?? 0) + 1);
  }
  const [first, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  if (count >= 2 && first >= 1) rows.forEach((r, i) => { r.rank = first + i; });

  const title = await ocr(whiteText(px, { x0: 0, x1: px.width, y0: 0, y1: rows[0].box.y0 }), "text");
  const trap = title.map((l) => l.text.match(/trap\D{0,2}([12])\b/i)?.[1]).find(Boolean);
  return { rows, trap: trap ? (Number(trap) as 1 | 2) : null };
}

/** `key` stays the same when screenshots are added. */
export type BoardRow = { key: string; rank: number; name: string; damage: number; crop?: string };
export type Board = { rows: BoardRow[]; missing: { from: number; to: number }[]; trap: 1 | 2 | null };

/** Game day (UTC) of the latest run of this trap that had started when the screenshot was taken. */
export function runDay(takenAt: number, startHour: number): string {
  return new Date(takenAt - startHour * 3_600_000).toISOString().slice(0, 10);
}

/** Join screenshots (any order, overlapping or not) into one ranking, and list ranks no screenshot shows. */
export function mergeShots(shots: Shot[]): Board {
  const seen: { row: ShotRow; shot: number }[] = [];
  shots.forEach((s, shot) => s.rows.forEach((r) => {
    // The same damage on two screenshots is the same row (scores run to nine digits), unless the ranks differ.
    const old = seen.find((o) => o.shot !== shot && o.row.damage === r.damage && (o.row.rank == null || r.rank == null || o.row.rank === r.rank));
    if (!old) seen.push({ row: { ...r }, shot });
    else {
      old.row.rank ??= r.rank;
      old.row.crop ??= r.crop;
    }
  }));
  const sorted = seen.map((o) => o.row).sort((a, b) => b.damage - a.damage || (a.rank ?? 0) - (b.rank ?? 0));
  const missing: Board["missing"] = [];
  let prev = 0;
  const same = new Map<number, number>();
  const rows = sorted.map(({ rank: read, name, damage, crop }) => {
    const rank = read != null && read > prev ? read : prev + 1;
    if (rank > prev + 1) missing.push({ from: prev + 1, to: rank - 1 });
    prev = rank;
    const n = (same.get(damage) ?? 0) + 1;
    same.set(damage, n);
    return { key: `${damage}#${n}`, rank, name, damage, crop };
  });
  const traps = new Set(shots.map((s) => s.trap).filter((t) => t != null));
  return { rows, missing, trap: traps.size === 1 ? [...traps][0] : null };
}
