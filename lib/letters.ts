// Turns the text of a leasing letter or memo (Indonesian, read from a scan) into draft dashboard changes.
// Pure functions without imports, so it runs in the browser and in plain Node.

export type DocType = "opening" | "termination" | "termination_cancelled" | "start_change" | "relief" | "lease_new" | "lease_renewal" | "business_change" | "other";
export type ReliefType = "rent_relief" | "service_charge" | "rent_free" | "discount" | "reduced_percentage" | "other";
export type AppliesTo = "rent" | "service_charge" | "both";

export type LetterTenant = {
  id: number; name: string; unit: string | null; sqm: number | null; status: string; scheme: string;
  lease_start: string | null; lease_end: string | null; contract_start: string | null; first_opened: string | null;
};
export type LetterTerm = { tenant_id: number; kind: string; start_date: string | null; end_date: string | null; min_rent: number | null; rent_pct: number | null };

export type DateField = "opening" | "start" | "end";
export type DateChange = { kind: "date"; tenant_id: number | null; field: DateField; value: string };
export type ReliefChange = {
  kind: "relief"; tenant_id: number | null; type: ReliefType; applies_to: AppliesTo; description: string;
  amount: number | null; start: string; end: string;
};
export type TermsChange = { kind: "terms"; tenant_id: number | null; start: string; end: string; pct: number | null; min_rent: number | null };
export type Change = DateChange | ReliefChange | TermsChange;

export type Letter = {
  type: DocType;
  subject: string;
  doc_no: string | null;
  doc_date: string | null;
  /** tenant name as the letter writes it */
  name: string | null;
  unit: string | null;
  tenant_id: number | null;
  changes: Change[];
  /** things to check by eye; keys are translated by the page */
  warnings: Warning[];
};
export type Warning = "no_tenant" | "no_dates" | "handwriting" | "period_guess" | "sqm_rent" | "utilities" | "brand" | "renovation" | "request_only" | "nothing_found";

const MONTHS = ["januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus", "september", "oktober", "november", "desember"];
const MON = "(Januari|Februari|Pebruari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Nopember|Desember)";
const DATE = `(\\d{1,2})\\s*${MON}\\s*(20\\d{2})`;
const pad = (n: number) => String(n).padStart(2, "0");
const monthNo = (m: string) => MONTHS.indexOf(m.toLowerCase().replace("pebruari", "februari").replace("nopember", "november")) + 1;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (d: string, m: string, y: string) => {
  const mo = monthNo(m), da = Number(d);
  return mo && da >= 1 && da <= lastDay(Number(y), mo) ? `${y}-${pad(mo)}-${pad(da)}` : null;
};
export const addDays = (s: string, n: number) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10);
/** Last day of a lease of n months that starts on s. */
export function leaseEnd(s: string, n: number): string {
  const [y, m, d] = s.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  const ty = Math.floor(t / 12), tm = (t % 12) + 1;
  return addDays(`${ty}-${pad(tm)}-${pad(Math.min(d, lastDay(ty, tm)))}`, -1);
}
const firstDate = (t: string, re: RegExp) => {
  const m = t.match(re);
  return m ? iso(m[m.length - 3], m[m.length - 2], m[m.length - 1]) : null;
};

// ---- numbers -------------------------------------------------------------
const WORDS: Record<string, number> = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11 };
/** "lima puluh" → 50, "tujuh koma lima" → 7.5 */
export function wordNumber(s: string): number | null {
  const [whole, dec] = s.toLowerCase().split(/\s+koma\s+/);
  let total = 0, cur = 0, ok = false;
  for (const w of whole.split(/\s+/)) {
    if (w === "puluh") { total += (cur || 1) * 10; cur = 0; ok = true; }
    else if (w === "belas") { total += cur + 10; cur = 0; ok = true; }
    else if (w in WORDS) { cur = WORDS[w]; ok = true; }
  }
  if (!ok) return null;
  const v = total + cur;
  return dec && dec.trim() in WORDS ? v + WORDS[dec.trim()] / 10 : v;
}
/** A percentage as the scan reads it. "%" often comes out as extra characters: 50% → "5096", 5% → "5Yo", 7% → "796". */
export function scanPercent(raw: string, words?: string | null): number | null {
  if (words) {
    const w = wordNumber(words.replace(/persen/i, ""));
    if (w != null) return w;
  }
  const s = raw.replace(",", ".").replace(/\s/g, "");
  let m = s.match(/^(\d{1,2}(?:\.\d)?)(?:%|Yo|yo|9o|9\/6|"\/o|o\/o|0\/0)/);
  if (m) return Number(m[1]);
  m = s.match(/^(\d{1,2}(?:\.\d)?)(?:9\d|2\d|0[69])$/);
  if (m) return Number(m[1]);
  return null;
}
const rupiah = (s: string) => Number(s.replace(/[^\d]/g, "")) || null;

// ---- names ---------------------------------------------------------------
const plain = (s: string) => s.toUpperCase().replace(/['’`!.]/g, "").replace(/&/g, " ").replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const ALIASES: [RegExp, string][] = [
  [/^MARKS (AND )?SPENCER/, "M&S"], [/^GUESS ACCESSORIES/, "GUESS ACC"], [/^HOOPS INDONESIA/, "HOOPS I"], [/^JACK NICKLAUS/, "JACK NICKLAUS & JOBBS"],
  [/^GOKANA/, "GOKANA TEPPAN"], [/^BABYZ STATION/, "BABYZ"], [/^BRAUN BUFFEL/, "BRAUN"], [/^CALVIN KLEIN/, "CALVIN"], [/^TOMMY HILFIGER/, "TOMMY"],
  [/^HONG TANG/, "HONG TANG"], [/^DYNAMIC BAKERY/, "DYNAMIC"], [/^PRIMAVERA/, "PRIMAVERA"],
];
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}
/** Lot numbers in a comparable form: "F - 035 & F - 036" → ["F035","F036"]. */
export function lotKeys(s: string | null): string[] {
  if (!s) return [];
  const out: string[] = [];
  let zone = "";
  for (const m of s.toUpperCase().matchAll(/(IC|FC|ATM|F|I|K)?\s*[-—–]?\s*(\d{1,3})\s*([A-C])?(?![A-Z0-9])/g)) {
    zone = m[1] || zone;
    if (zone) out.push(`${zone}${m[2].padStart(3, "0")}${m[3] ?? ""}`);
  }
  return out;
}
export function findTenant(name: string | null, unit: string | null, tenants: LetterTenant[]): number | null {
  const lots = new Set(lotKeys(unit));
  const n = name ? plain(name) : "";
  const alias = n ? ALIASES.find(([re]) => re.test(n))?.[1] : undefined;
  let best: { id: number; score: number } | null = null;
  for (const t of tenants) {
    const p = plain(t.name);
    let score = 0;
    if (n) {
      if (alias ? t.name === alias : p === n) score = 10;
      else if (!alias && n.length > 2 && (n.startsWith(p + " ") || p.startsWith(n + " "))) score = 8;
      else if (!alias && n.length > 4 && editDistance(n, p) <= Math.floor(Math.max(n.length, p.length) / 5)) score = 7;
    }
    // the lot alone is only a hint: lots change tenants
    if (lots.size && lotKeys(t.unit).some((k) => lots.has(k))) score += n && !score ? 0 : 3;
    if (score && t.status === "active") score += 1;
    if (score > (best?.score ?? (n ? 6 : 3))) best = { id: t.id, score };
  }
  return best?.id ?? null;
}

// ---- reading -------------------------------------------------------------
const flat = (s: string) => s.replace(/[“”„"]+/g, '"').replace(/[‘’`]/g, "'").replace(/\s+/g, " ").trim();
const quoted = (s: string) => [...s.matchAll(/"\s*([^"]{2,60}?)\s*"/g)].map((m) => m[1].replace(/^['\s]+|['\s,]+$/g, "")).filter((q) => /[A-Za-z]{2}/.test(q));

function subjectOf(t: string): string {
  const m = t.match(/\b(?:Perihal|Hal)\s*:\s*(.{5,320}?)(?=\s(?:Dengan hormat|Sehubungan dengan|Merujuk pada|Bersama ini|Pertama-tama)|$)/i);
  // a ruled line under the subject scans as a run of dashes and stray letters
  return (m?.[1] ?? "").split(/\s*[-—–_=]{3,}/)[0].trim();
}

export function classify(subject: string, t: string): DocType {
  const s = subject;
  if (/actual opening/i.test(s) || /actual opening\s*:/i.test(t)) return "opening";
  if (/pembatalan/i.test(s) && /(pengakhiran|akhir sewa)/i.test(s)) return "termination_cancelled";
  if (/papan reklame|gudang/i.test(s)) return "other";
  if (/pemunduran tanggal awal sewa|perubahan tanggal awal sewa/i.test(s)) return "start_change";
  if (/pengakhiran sewa|akhir sewa/i.test(s)) return "termination";
  if (/perubahan (nama|jenis usaha|brand)/i.test(s)) return "business_change";
  if (/konfirmasi perpanjangan sewa/i.test(s)) return "lease_renewal";
  if (/konfirmasi penawaran sewa/i.test(s)) return "lease_new";
  if (/kebijakan|keringanan|diskon|support biaya sewa/i.test(s)) return "relief";
  return "other";
}

/** The relief period. Months without a day run from the first to the last day. */
function period(t: string): { start: string; end: string; sure: boolean } | null {
  const said = t.match(/(\d{1,2})\s*\(\s*([a-z ]+?)\s*\)\s*bulan/i);
  const sep = "(?:hingga|sampai dengan|sampai|s\\/d|s\\.d\\.?|-|—|–)";
  const full = t.match(new RegExp(`${DATE}\\s*${sep}\\s*(?:tanggal\\s*)?${DATE}`, "i"));
  if (full) {
    const a = iso(full[1], full[2], full[3]), b = iso(full[4], full[5], full[6]);
    if (a && b && a <= b) return { start: a, end: b, sure: true };
    // the end date has a typing mistake: trust the start and the number of months
    if (a && said) return { start: a, end: leaseEnd(a, Number(said[1])), sure: false };
  }
  const months = t.match(new RegExp(`${MON}\\s*(20\\d{2})\\s*${sep}\\s*(?:dengan\\s*)?(?:bulan\\s*)?${MON}\\s*(20\\d{2})`, "i"));
  const mk = (m1: string, y1: string, m2: string, y2: string) => {
    const a = monthNo(m1), b = monthNo(m2);
    return { start: `${y1}-${pad(a)}-01`, end: `${y2}-${pad(b)}-${pad(lastDay(Number(y2), b))}` };
  };
  const count = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + 1;
  if (months) {
    const p = mk(months[1], months[2], months[3], months[4]);
    if (p.start <= p.end) return { ...p, sure: !said || Number(said[1]) === count(p.start, p.end) };
  }

  // tables: columns get mixed, so take the dates that are not the letter's own or a reference's, and check them against "(6 (enam) bulan)"
  const rest = t.replace(new RegExp(`(?:Jakarta,|tertanggal|pada tanggal|tanggal)\\s*${DATE}`, "gi"), " ");
  const dated = [...rest.matchAll(new RegExp(DATE, "gi"))].map((m) => iso(m[1], m[2], m[3])).filter(Boolean) as string[];
  if (dated.length >= 2) {
    dated.sort();
    return { start: dated[0], end: dated.at(-1)!, sure: false };
  }
  const found = [...rest.matchAll(new RegExp(`${MON}\\s*(20\\d{2})`, "gi"))].map((m) => `${m[2]}-${pad(monthNo(m[1]))}`).sort();
  if (found.length >= 2) {
    const a = found[0], b = found.at(-1)!;
    return { start: `${a}-01`, end: `${b}-${pad(lastDay(Number(b.slice(0, 4)), Number(b.slice(5))))}`, sure: !!said && Number(said[1]) === count(a, b) };
  }
  if (found.length === 1 && said) {
    // only the last month kept its year: count back
    const [y, m] = found[0].split("-").map(Number);
    const from = y * 12 + m - Number(said[1]);
    return { start: `${Math.floor(from / 12)}-${pad((from % 12) + 1)}-01`, end: `${found[0]}-${pad(lastDay(y, m))}`, sure: false };
  }
  return null;
}

/** Rent the lease asks for on a given day: the fixed rent, or the minimum for revenue sharing tenants. */
export function rentOn(tenantId: number, day: string, terms: LetterTerm[]): number | null {
  const hit = terms
    .filter((x) => x.tenant_id === tenantId && (x.kind === "rent" || x.kind === "minimum") && x.min_rent && (!x.start_date || x.start_date <= day) && (!x.end_date || x.end_date >= day))
    .sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""))[0];
  return hit?.min_rent ?? null;
}

const PCT = `(\\d[\\d.,]*(?:\\s?%|[^\\s(\\d]{0,4}))\\s*(?:\\(\\s*([a-z ]+?)(?:\\s*persen)?\\s*\\))?`;
const id = (n: number) => n.toLocaleString("id-ID");

function readRelief(t: string, tenant: LetterTenant | null, terms: LetterTerm[], out: Letter) {
  // in a reply letter only the part after "can grant" counts: before it, the letter repeats what the tenant asked for
  let body = t;
  const at = [/dapat memberikan/i, /memberikan kebijakan khusus/i, /memberikan kebijakan sewa/i, /dapat (?:kami )?setujui/i, /dapat menyetujui permohonan/i].map((re) => t.search(re)).filter((i) => i > 0);
  if (!/\bM ?E ?M ?O\b/.test(t.slice(0, 1500)) && at.length) body = t.slice(Math.min(...at));
  body = body.split(/Hal\s*[-—–]\s*hal (?:menyangkut|mengenai)|Kami mohon agar kebijakan/i)[0];
  const p = period(body) ?? period(t);
  if (!p) out.warnings.push("no_dates");
  else if (!p.sure) out.warnings.push("period_guess");
  const start = p?.start ?? "", end = p?.end ?? "";
  const rent = tenant && start ? rentOn(tenant.id, start, terms) : null;
  const add = (c: Omit<ReliefChange, "kind" | "tenant_id" | "start" | "end">) => out.changes.push({ kind: "relief", tenant_id: tenant?.id ?? null, start, end, ...c });

  const noMin = /bebas\s+(?:harga\s+|biaya\s+)?(?:sewa\s+minimum|minimum\s+sewa)/i.test(body) || /bebas\s+(?:harga\s+|biaya\s+)?(?:sewa\s+minimum|minimum\s+sewa)/i.test(out.subject);
  const allFree = /bebas\s+biaya\s+sewa|bebas\s+sewa\b|free rental/i.test(body.replace(/bebas biaya sewa minimum/gi, "")) || /bebas\s+(?:yo|%|9\/6|9o|90|ya|yg|\S{1,3})\s+revenue/i.test(body) || (/bebas biaya sewa/i.test(out.subject) && !noMin);
  const newPct = body.match(new RegExp(`(?:revenue sharing|menjadi|persentase sewa)\\s*(?:sebesar|menjadi sebesar)\\s*${PCT}`, "i"));
  const disc = body.match(new RegExp(`diskon\\s+(?:biaya\\s+)?sewa\\s+sebesar\\s+${PCT}`, "i")) ?? (/diskon biaya sewa/i.test(out.subject) ? body.match(new RegExp(`sebesar\\s+${PCT}`, "i")) : null);
  const newMin = body.match(/(?:harga\s+)?sewa\s+minimum\s+menjadi\s+Rp\.?\s*([\d.,]+)/i);

  // memo tables mix their columns: "dengan Revenue Sharing [period column] sebesar 5% (lima persen)"
  const tablePct = noMin && !newPct ? body.match(new RegExp(`dengan\\s+Revenue\\s+Sharing.{0,60}?sebesar\\s+${PCT}`, "i")) ?? body.match(new RegExp(`dengan\\s+Revenue\\s+Sharing.{0,120}?sebesar\\s+${PCT}`, "i")) : null;
  const pctHit = newPct ?? tablePct;
  if (pctHit && noMin) {
    const v = scanPercent(pctHit[1], pctHit[2]);
    add({ type: "reduced_percentage", applies_to: "rent", description: `Bebas harga sewa minimum, revenue sharing menjadi ${v ?? "?"}% dari penjualan bersih`, amount: rent });
  } else if (noMin) add({ type: "rent_relief", applies_to: "rent", description: "Bebas harga sewa minimum, persentase tetap sesuai kontrak", amount: rent });
  else if (newMin) {
    const v = rupiah(newMin[1].replace(/[.,]-?$/, ""));
    add({ type: "rent_relief", applies_to: "rent", description: `Harga sewa minimum menjadi Rp ${v ? id(v) : "?"}`, amount: v && rent && rent > v ? rent - v : null });
  } else if (disc) {
    const v = scanPercent(disc[1], disc[2]);
    add({ type: "discount", applies_to: "rent", description: `Diskon biaya sewa ${v ?? "?"}%`, amount: v && rent ? Math.round((rent * v) / 100) : null });
  } else if (allFree) add({ type: "rent_free", applies_to: "rent", description: "Bebas biaya sewa", amount: rent });

  // service charge: "menjadi Rp 30.000,- ... dari ... Rp 70.000,-" or the two columns of a memo table
  const scText = body.match(/service charge.{0,30}?menjadi\s+Rp\.?\s*([\d.]+).{0,120}?sebesar\s+Rp\.?\s*([\d.]+)/i);
  const scTable = body.match(/service charge\s*:.{0,60}?service charge\s*:.{0,80}?Rp\.?\s*([\d.]+).{0,80}?Rp\.?\s*([\d.]+)/i);
  const sc = scText ? [rupiah(scText[1]), rupiah(scText[2])] : scTable ? [rupiah(scTable[2]), rupiah(scTable[1])] : null;
  if (sc && sc[0] != null && sc[1] && sc[0] < sc[1]) {
    add({ type: "service_charge", applies_to: "service_charge", description: `Service charge menjadi Rp ${id(sc[0])}/m²/bulan, sebelumnya Rp ${id(sc[1])}/m²/bulan`, amount: tenant?.sqm ? Math.round((sc[1] - sc[0]) * tenant.sqm) : null });
  }
  if (/utilitas/i.test(body) && /diskon/i.test(body)) out.warnings.push("utilities");
  if (!out.changes.length) out.warnings.push("nothing_found");
}

function readLease(t: string, tenant: LetterTenant | null, out: Letter) {
  const start = firstDate(t, new RegExp(`Tanggal Awal Sewa\\b(?!, dan)[^0-9]{0,90}?${DATE}`, "i"));
  const months = t.match(/Jangka Waktu Sewa selama\s*[-:]?\s*(\d{1,3})\s*\(/i);
  const end = firstDate(t, new RegExp(`Tanggal Akhir Sewa\\s*[:;.-]?\\s*[-—:]*\\s*${DATE}`, "i")) ?? (start && months ? leaseEnd(start, Number(months[1])) : null);
  const tid = tenant?.id ?? null;
  // a renewal starts when the current term ends, so only the new end date changes on the dashboard
  if (start && out.type === "lease_new") out.changes.push({ kind: "date", tenant_id: tid, field: "start", value: start });
  if (end) out.changes.push({ kind: "date", tenant_id: tid, field: "end", value: end });
  const pct = t.match(new RegExp(`${PCT}\\s+dari\\s+Total\\s+Penjualan`, "i"));
  const min = t.match(/Harga Sewa Minimum adalah sebesar\s*:?\s*Rp\.?\s*([\d.]+)/i);
  const p = pct ? scanPercent(pct[1], pct[2]) : null;
  if (p != null) out.changes.push({ kind: "terms", tenant_id: tid, start: start ?? "", end: end ?? "", pct: p, min_rent: min ? rupiah(min[1]) : null });
  else out.warnings.push("sqm_rent");
  if (!start || !end) out.warnings.push("no_dates");
  out.warnings.push("handwriting");
}

export function readLetter(text: string, fileName: string, tenants: LetterTenant[], terms: LetterTerm[]): Letter[] {
  const t = flat(text);
  const subject = subjectOf(t);
  let type = classify(subject, t);
  if (type === "other" && !subject) type = classify(fileName.replace(/[_-]+/g, " "), t);
  // the letter's own number stands above "Perihal"; numbers further down belong to the letters it refers to
  const no = t.split(/\bPerihal\b/i)[0].match(/\bNo\.?\s*:?\s*(\d{3}\/[A-Z]{2}\/SV[A-Z0-9]*\/[^\s),;"]+)/i);
  const ref = no?.[1].replace(/\/([XVI1l!|]+)\/(\d\d)/, (_, r, y) => `/${r.replace(/[1l!|]/g, "I")}/${y}`).replace("UN!T", "UNIT").replace(/Rev[il]$/, "Rev1") ?? null;
  const doc_date = firstDate(t, new RegExp(`Jakarta\\s*,\\s*${DATE}`, "i")) ?? firstDate(t, new RegExp(`Tanggal\\s*:?\\s*${DATE}`, "i"));

  // tenant: the quoted name in the subject, then anywhere in the letter
  const names = [...quoted(subject), ...quoted(t)].map((n) => n.split(/\s+\/\s+/)[0]).filter((n) => !/^(SVO|SVOM)$/i.test(n));
  const lot = (s: string) => {
    const m = s.match(/(?:Unit\s*#?|\/)\s*((?:IC|FC|F|I|1|l|K)\s*[-—–]+\s*\d{2,3}\s?[A-C]?(?:\s*(?:&|,|dan)\s*#?\s*(?:(?:IC|FC|F|I|1|l|K)\s*[-—–]+\s*)?\d{2,3}\s?[A-C]?)*)(?![0-9])/);
    return m ? m[1].replace(/(^|[\s&,#])[1l](\s*[-—–])/g, "$1I$2").replace(/#/g, "").replace(/\s*[-—–]+\s*/g, " - ").trim() : null;
  };
  const unit = lot(subject) ?? lot(t);
  let tenantId: number | null = null;
  let name: string | null = names[0] ?? null;
  for (const n of names.slice(0, 6)) {
    tenantId = findTenant(n, unit, tenants);
    if (tenantId != null) { name = n; break; }
  }

  const base = (): Letter => ({ type, subject, doc_no: ref, doc_date, name, unit, tenant_id: tenantId, changes: [], warnings: [] });

  // a memo for a group ("Tenant-Tenant MAP Fashion") lists its tenants in a table: one draft with a change per tenant
  if (type === "relief" && !quoted(subject).length) {
    const u = plain(t);
    const named = tenants.filter((x) => {
      const p = plain(x.name);
      const long = ALIASES.find(([, a]) => a === x.name)?.[0];
      return (p.length > 3 && new RegExp(`(^| )${p}( |$)`).test(u)) || (!!long && new RegExp(long.source.replace("^", "(^| )")).test(u));
    });
    // names the scan garbled: go by the lots nobody named so far
    const taken = new Set(named.flatMap((x) => lotKeys(x.unit)));
    const lots = new Set([...t.matchAll(/\b(?:IC|FC|F|I)\s*[-—–]\s*\d{2,3}\s?[A-C]?(?![0-9])/g)].flatMap((m) => lotKeys(m[0])));
    const byLot = tenants.filter((x) => !named.includes(x) && lotKeys(x.unit).length > 0 && lotKeys(x.unit).every((k) => lots.has(k) && !taken.has(k)));
    const list = [...named, ...byLot.filter((x) => x.status === "active" || !byLot.some((y) => y !== x && y.status === "active" && lotKeys(y.unit).some((k) => lotKeys(x.unit).includes(k))))];
    if (list.length > 1) {
      const all = base();
      all.tenant_id = null;
      all.name = null;
      for (const x of list) {
        const one = base();
        readRelief(t, x, terms, one);
        all.changes.push(...one.changes);
        for (const w of one.warnings) if (!all.warnings.includes(w)) all.warnings.push(w);
      }
      return [all];
    }
  }

  const out = base();
  const tenant = tenants.find((x) => x.id === tenantId) ?? null;
  const date = (field: DateField, value: string | null) => value && out.changes.push({ kind: "date", tenant_id: tenantId, field, value });

  if (type === "opening") {
    date("opening", firstDate(t, new RegExp(`Actual Opening[\\s:;—–-]*(?:\\S\\s+)?${DATE}`, "i")));
    date("start", firstDate(t, new RegExp(`Tanggal Awal Sewa[\\s:;—–-]*(?:\\S\\s+)?${DATE}`, "i")));
  } else if (type === "termination") {
    date("end", firstDate(t, new RegExp(`${DATE}\\s*\\(\\s*Tanggal Akhir Sewa`, "i")) ?? firstDate(t, new RegExp(`berakhir(?: lebih awal)?\\s*(?:pada|per)?\\s*tanggal\\s*${DATE}`, "i")));
  } else if (type === "termination_cancelled") {
    date("end", firstDate(t, new RegExp(`Jangka Waktu Sewa.{0,220}?sampai dengan\\s*(?:tanggal\\s*)?${DATE}`, "i")));
  } else if (type === "start_change") {
    date("start", firstDate(t, new RegExp(`(?:berubah menjadi|menjadi efektif pada)\\s*(?:tanggal\\s*)?${DATE}`, "i")));
  } else if (type === "relief") readRelief(t, tenant, terms, out);
  else if (type === "lease_new" || type === "lease_renewal") readLease(t, tenant, out);
  else if (type === "business_change") {
    out.warnings.push("brand");
    const from = firstDate(t, new RegExp(`(?:berlaku|efektif|terhitung|per tanggal|mulai)[^0-9]{0,60}?${DATE}`, "i")) ?? doc_date;
    out.changes.push({ kind: "relief", tenant_id: tenantId, type: "other", applies_to: "both", description: subject.replace(/"/g, "").slice(0, 300), amount: null, start: from ?? "", end: tenant?.lease_end ?? "" });
    if (/dibebaskan dari biaya sewa/i.test(t)) out.warnings.push("renovation");
  }
  if (tenantId == null) out.warnings.unshift("no_tenant");
  if (["opening", "termination", "termination_cancelled", "start_change"].includes(type) && !out.changes.length) out.warnings.push("no_dates");
  if (type === "other") out.warnings.push("nothing_found");
  return [out];
}
