// Copies the text reader (Tesseract, Indonesian) and the PDF worker into public/ocr, so letters are read
// in the browser with files from this site only. Runs before dev and build; public/ocr is git-ignored.
import { cpSync, mkdirSync } from "node:fs";
const out = "public/ocr";
mkdirSync(`${out}/core`, { recursive: true });
cpSync("node_modules/tesseract.js/dist/worker.min.js", `${out}/worker.min.js`);
for (const v of ["lstm", "simd-lstm", "relaxedsimd-lstm"]) cpSync(`node_modules/tesseract.js-core/tesseract-core-${v}.wasm.js`, `${out}/core/tesseract-core-${v}.wasm.js`);
cpSync("node_modules/@tesseract.js-data/ind/4.0.0_best_int/ind.traineddata.gz", `${out}/ind.traineddata.gz`);
cpSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", `${out}/pdf.worker.min.mjs`);
cpSync("node_modules/pdfjs-dist/wasm", `${out}/wasm`, { recursive: true });
