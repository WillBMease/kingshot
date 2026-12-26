// Reads Bear Trap screenshots in the visitor's browser (tesseract.js, served from /ocr). The images
// are never uploaded: only the names and numbers the officer saves reach the server.
import type { Worker } from "tesseract.js";
import { readShot, readWidth, type Gray, type Ocr, type Shot } from "./bearRead";

const PAD = 12; // the reader needs white space around small pieces

function toCanvas({ data, width, height }: Gray): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width + PAD * 2; c.height = height + PAD * 2;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(c.width, c.height);
  img.data.fill(255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = ((y + PAD) * c.width + x + PAD) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = data[y * width + x];
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function reader(worker: Worker): Ocr {
  let mode: "text" | "digits" | null = null;
  return async (img, want) => {
    if (want !== mode) {
      // Page layouts: 11 = scattered text, 6 = one block.
      await worker.setParameters({
        tessedit_pageseg_mode: (want === "text" ? "11" : "6") as never,
        tessedit_char_whitelist: want === "text" ? "" : "0123456789",
        user_defined_dpi: "200",
      });
      mode = want;
    }
    const { data } = await worker.recognize(toCanvas(img), {}, { blocks: true, text: false });
    const off = (b: { x0: number; y0: number; x1: number; y1: number }) => ({ x0: b.x0 - PAD, y0: b.y0 - PAD, x1: b.x1 - PAD, y1: b.y1 - PAD });
    return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines)).map((l) => ({
      text: l.text.trim(), confidence: l.confidence, bbox: off(l.bbox),
      words: l.words.map((w) => ({ text: w.text, bbox: off(w.bbox) })),
    }));
  };
}

async function readFile(file: File, tag: string, ocr: Ocr): Promise<Shot> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = Math.round(readWidth(img.naturalWidth, img.naturalHeight));
    c.height = Math.round(img.naturalHeight * c.width / img.naturalWidth);
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const shot = await readShot(ctx.getImageData(0, 0, c.width, c.height), tag, ocr);
    // A small picture of each row, to check the reading against.
    for (const r of shot.rows) {
      const pad = 8, w = r.box.x1 - r.box.x0 + pad * 2, h = r.box.y1 - r.box.y0 + pad * 2;
      const piece = document.createElement("canvas");
      piece.width = w; piece.height = h;
      piece.getContext("2d")!.drawImage(c, r.box.x0 - pad, r.box.y0 - pad, w, h, 0, 0, w, h);
      r.crop = piece.toDataURL("image/jpeg", 0.8);
    }
    return shot;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `takenAt`: when the newest readable screenshot was taken, as far as the file says (0 if none). */
export type ReadResult = { shots: Shot[]; failed: string[]; takenAt: number };

/** Read screenshots one after another. `failed` names the files with no damage ranking on them. */
export async function readScreenshots(files: File[], tag: string, onProgress: (done: number) => void): Promise<ReadResult> {
  const { createWorker } = await import("tesseract.js");
  const base = `${location.origin}/ocr`;
  const worker = await createWorker("eng", 1, { workerPath: `${base}/worker.min.js`, corePath: base, langPath: base, workerBlobURL: false });
  const out: ReadResult = { shots: [], failed: [], takenAt: 0 };
  try {
    const ocr = reader(worker);
    for (const [i, f] of files.entries()) {
      onProgress(i);
      try {
        const shot = await readFile(f, tag, ocr);
        if (!shot.rows.length) { out.failed.push(f.name); continue; }
        out.shots.push(shot);
        out.takenAt = Math.max(out.takenAt, f.lastModified);
      } catch {
        out.failed.push(f.name);
      }
    }
  } finally {
    await worker.terminate();
  }
  return out;
}
