// Build the weekly snapshot payload locally (same code the upload page uses).
// Usage: node scripts/build_snapshot.mjs occupancy.xlsx renewal.xlsx names.txt out.json   (password in env XLSX_PASSWORD)
import fs from "node:fs";
import { buildPayload } from "../lib/ingest.ts";
const [occ, ren, names, out] = process.argv.slice(2);
const p = await buildPayload(fs.readFileSync(occ), fs.readFileSync(ren), process.env.XLSX_PASSWORD ?? "", fs.readFileSync(names, "utf8").split("\n").filter(Boolean));
fs.writeFileSync(out, JSON.stringify(p));
console.log(p.report_date, p.summary, p.stores.length, "stores", p.rents.length, "rents", p.renewals.length, "renewal rows");
