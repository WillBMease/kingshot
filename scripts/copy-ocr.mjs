// Copies the text reader's files (tesseract.js) from node_modules to public/ocr, so the Bear Trap
// upload page loads them from our own site. Runs before `npm run dev` and `npm run build`.
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public/ocr");
mkdirSync(out, { recursive: true });
const files = [
  "tesseract.js/dist/worker.min.js",
  // One of these is used, depending on what the browser supports.
  "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
];
for (const f of files) {
  const from = join(root, "node_modules", f), to = join(out, f.split("/").at(-1));
  if (statSync(to, { throwIfNoEntry: false })?.size !== statSync(from).size) copyFileSync(from, to);
}
