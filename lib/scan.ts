// Reads a letter in the browser: PDF pages or a photo become images, then text. Nothing leaves the computer here.
import type { Worker } from "tesseract.js";

export type Scan = { text: string; pages: string[]; total: number; sha: string };
/** The facts stand on the first pages; the rest of an LOI is standard conditions. */
const MAX_PAGES = 3;
const WIDTH = 1700;

let worker: Promise<Worker> | null = null;
function reader() {
  worker ??= import("tesseract.js").then(({ createWorker }) =>
    createWorker("ind", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr", workerBlobURL: false })
  ).catch((e) => { worker = null; throw e; });
  return worker;
}
export async function closeReader() {
  const w = worker;
  worker = null;
  if (w) await (await w).terminate();
}

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  return { c, g };
}
const picture = (c: HTMLCanvasElement) => new Promise<string>((ok, no) => c.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : no(new Error("no picture"))), "image/jpeg", 0.8));

export async function scanFile(file: File, onPage: (page: number, of: number) => void): Promise<Scan> {
  const buf = await file.arrayBuffer();
  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const texts: string[] = [], pages: string[] = [];

  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/ocr/pdf.worker.min.mjs";
    const task = pdfjs.getDocument({ data: new Uint8Array(buf), wasmUrl: "/ocr/wasm/" });
    const pdf = await task.promise;
    const n = Math.min(pdf.numPages, MAX_PAGES), total = pdf.numPages;
    for (let i = 1; i <= n; i++) {
      onPage(i, n);
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
      const { c } = canvasOf(viewport.width, viewport.height);
      await page.render({ canvas: c, viewport }).promise;
      pages.push(await picture(c));
      // a PDF made on a computer already carries its text
      const own = (await page.getTextContent()).items.map((x) => ("str" in x ? x.str + (x.hasEOL ? "\n" : " ") : "")).join("");
      texts.push(own.trim().length > 200 ? own : (await (await reader()).recognize(c)).data.text);
    }
    await task.destroy();
    return { text: texts.join("\n"), pages, total, sha };
  }

  onPage(1, 1);
  const img = await createImageBitmap(file);
  const k = Math.min(2, Math.max(img.width, img.height) > 0 ? WIDTH / Math.min(img.width, img.height) : 1);
  const { c, g } = canvasOf(img.width * k, img.height * k);
  g.drawImage(img, 0, 0, c.width, c.height);
  pages.push(await picture(c));
  texts.push((await (await reader()).recognize(c)).data.text);
  return { text: texts.join("\n"), pages, total: 1, sha };
}
