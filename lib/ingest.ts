// Reads the weekly OCCUPANCY and RENEWAL databases (password-protected .xlsx) into the
// payload that the Supabase function `ingest_snapshot` stores and applies.
// Kept free of relative imports so scripts/ can run it with plain Node.
import ExcelJS from "exceljs";
import officeCrypto from "officecrypto-tool";

type Cell = ExcelJS.CellValue;
type Row = Cell[]; // 1-based, like ExcelJS row.values

export type Scheme = "revenue_sharing" | "stepped" | "flat" | "flat_short";

export type StoreState = {
  store: string;            // name as written in the occupancy database
  tenant: string | null;    // matching tenant in Supabase, when there is one
  units: string;
  sqm: number;
  scheme: Scheme;
  status: "active" | "ended";
  first_opened: string;
  contract_start: string;
  contract_type: "new" | "renewal";
  lease_end: string;
  monthly_rent: number | null;
  monthly_sc: number | null;
  category: string;
  zone: string;
  rent_terms: string;
} & Attrs;

/** Descriptive fields of a store, as written in the occupancy database. */
export type Attrs = {
  theme: string | null;       // FOOD & BEVERAGE, FASHION & LIFESTYLE, ...
  class_name: string | null;  // SHOES & BAGS, COFFEE, TEA & MILK, ...
  segment: string | null;
  unit_type: string | null;   // UNIT, ISLAND, ATM
  area_type: string | null;   // SPECIALTY STORE (>100-300), LARGE STORE, ...
  retail_group: string | null; // MAP, Erajaya, Boga, Kanmo, Ismaya, or the group as written
  company: string | null;
  experience: boolean | null; // CUSTOMER EXPERIENCE
};

/** One row per lot in the mall right now, vacant lots included (drives the layout). */
export type UnitRow = {
  unit: string;
  zone_name: string | null;
  sqm: number;
  store: string;
  tenant: string | null;
  status: "occupied" | "vacant" | "upcoming";
  scheme: string | null;
  start_date: string | null;
  end_date: string | null;
  monthly_rent: number | null;
  monthly_sc: number | null;
  /** false when the row's COUNT LOI or COUNT TENANT is 0: an extra row of a space already counted (e.g. Tory Burch's storage, Starbucks outside) */
  counted: boolean;
} & Attrs;

/** One row per store per lot: who traded where, and when. */
export type HistoryRow = { unit: string; zone_name: string | null; sqm: number; store: string; theme: string | null; scheme: string | null; start_date: string; end_date: string | null };

export type RentTerm = { tenant: string; label: string | null; start_date: string; end_date: string; min_rent: number; text: string };

export type RenewalRow = {
  sheet: "renewal" | "new_tenant";
  store: string;
  unit: string | null;
  scheme: string | null;
  start_now: string | null;
  end_now: string | null;
  start_new: string | null;
  end_new: string | null;
  status: string | null;
  remarks: string | null;
  deal_rent: number | null;
  /** RENEWAL sheet only: when the renewal deal / termination letter went out, and the KPI verdicts */
  deal_date?: string | null;
  termination_date?: string | null;
  ontime?: string | null;
  ontime_final?: string | null;
  deadline?: string | null;
  final_deadline?: string | null;
  sqm?: number | null;
};

export type Payload = {
  report_date: string | null;
  summary: { total_sqm: number; occupied_sqm: number; vacant_units: number; occupied_units: number; stores: number; renewals_in_progress: number };
  stores: StoreState[];
  rents: RentTerm[];
  renewals: RenewalRow[];
  units: UnitRow[];
  history: HistoryRow[];
  attrs: ({ tenant: string } & Attrs)[];
};

const SCHEMES: Record<string, Scheme> = {
  "REVENUE SHARING": "revenue_sharing",
  "STEPPED RENTAL": "stepped",
  "FLAT RENTAL": "flat",
  "FLAT SHORT RENTAL": "flat_short",
  "MULTI RENTAL": "flat",
};
// 1-based columns of the DATABASE sheet (header on row 9)
const C = { countLoi: 7, countTenant: 8, timeline: 9, store: 11, year: 13, start: 19, end: 20, zone: 27, unit: 28, sqm: 29, cls: 30, theme: 31, segment: 32, unitType: 33, scheme: 34, areaType: 35, group: 37, company: 38, eb: 39, sc: 42, br: 43, mr: 44 };
const GROUPS: [RegExp, string][] = [[/\bMAP\b/, "MAP"], [/ERAJAYA|\bPT ERA\b/, "Erajaya"], [/BOGA/, "Boga"], [/KANMO/, "Kanmo"], [/ISMAYA/, "Ismaya"]];
const clean = (v: string | null) => (!v || /^VACANT$/i.test(v) ? null : v.replace(/\s+/g, " ").trim());
export function retailGroup(group: string | null, company: string | null): string | null {
  const s = `${group ?? ""} ${company ?? ""}`.toUpperCase();
  for (const [re, name] of GROUPS) if (re.test(s)) return name;
  return clean(group);
}
const ALIASES: Record<string, string> = { "MARKS & SPENCER": "M&S", "GUESS ACCESSORIES": "GUESS ACC", "HOOPS INDONESIA": "HOOPS I", "JACK NICKLAUS & JOBB": "JACK NICKLAUS & JOBBS" };

const val = (c: Cell): unknown => {
  if (c && typeof c === "object" && !(c instanceof Date)) {
    const o = c as any;
    if ("result" in o) return o.result;
    if ("richText" in o) return o.richText.map((r: any) => r.text).join("");
    if ("text" in o) return o.text;
    if ("error" in o) return null;
    return null;
  }
  return c;
};
const str = (c: Cell) => {
  const v = val(c);
  return v == null ? null : String(v).trim() || null;
};
const num = (c: Cell) => {
  const v = val(c);
  return typeof v === "number" && isFinite(v) ? v : null;
};
const day = (c: Cell) => {
  const v = val(c);
  return v instanceof Date && !isNaN(+v) ? v.toISOString().slice(0, 10) : null;
};

function attrsOf(r: Row): Attrs {
  const eb = clean(str(r[C.eb]));
  return {
    theme: clean(str(r[C.theme])),
    class_name: clean(str(r[C.cls])),
    segment: clean(str(r[C.segment])),
    unit_type: clean(str(r[C.unitType])),
    area_type: clean(str(r[C.areaType])),
    retail_group: retailGroup(clean(str(r[C.group])), clean(str(r[C.company]))),
    company: clean(str(r[C.company])),
    experience: eb ? !/NON/i.test(eb) : null,
  };
}

function category(cls: string, theme: string): string {
  cls = cls.toUpperCase();
  theme = theme.toUpperCase();
  if (theme.includes("FOOD")) return "f&b";
  if (theme.includes("SERVICE")) return "services";
  if (cls.includes("SPORT")) return "sports";
  if (cls.includes("SHOES")) return "footwear";
  if (["EYEWEAR", "WATCH", "JEWEL", "ACCESSOR"].some((k) => cls.includes(k))) return "bags & accessories";
  if (cls.includes("BEAUTY")) return "beauty";
  if (cls.includes("FASHION")) return "apparel";
  return "home & lifestyle";
}
const zone = (unit: string) => ["FC", "IC", "ATM", "F", "I", "K"].find((p) => unit.toUpperCase().startsWith(p)) ?? "";
const isContractStart = (label: string | null) => {
  const l = (label ?? "").replace(/\s/g, "").toUpperCase();
  return l === "" || l.startsWith("TH1");
};

export function matchTenant(store: string, names: string[]): string | null {
  if (ALIASES[store]) return ALIASES[store];
  if (names.includes(store)) return store;
  const hits = names.filter((n) => store.startsWith(n + " ") || n.startsWith(store));
  return hits.sort((a, b) => b.length - a.length)[0] ?? null;
}

export async function openWorkbook(file: Buffer, password: string): Promise<ExcelJS.Workbook> {
  let buf = file;
  if (officeCrypto.isEncrypted(file)) buf = await officeCrypto.decrypt(file, { password });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  return wb;
}

const rowsOf = (ws: ExcelJS.Worksheet, from: number): Row[] => {
  const out: Row[] = [];
  ws.eachRow({ includeEmpty: false }, (r, n) => {
    if (n >= from) out.push(r.values as Row);
  });
  return out;
};

/** Every row of the DATABASE sheet is read, whatever the Excel TIMELINE filter shows. */
export function readOccupancy(wb: ExcelJS.Workbook, tenantNames: string[]) {
  const ws = wb.getWorksheet("DATABASE");
  if (!ws) throw new Error('The occupancy file has no "DATABASE" sheet.');
  const report_date = day(ws.getCell("A3").value as Cell);
  const rows = rowsOf(ws, 10).filter((r) => str(r[C.store]));

  // occupancy of the mall right now (PRESENT rows, including vacant units)
  const present = rows.filter((r) => str(r[C.timeline]) === "PRESENT");
  const vacant = present.filter((r) => str(r[C.scheme]) === "VACANT" || /^VACANT/i.test(str(r[C.store]) ?? "") || /^[A-Z]{1,3} - \d/.test(str(r[C.store]) ?? ""));
  const sumSqm = (rs: Row[]) => rs.reduce((a, r) => a + (num(r[C.sqm]) ?? 0), 0);
  // unit counts follow the file's COUNT LOI and COUNT TENANT columns, so a space split over two rows counts once (area still counts in full)
  const counted = (r: Row) => (num(r[C.countLoi]) ?? 1) > 0 && (num(r[C.countTenant]) ?? 1) > 0;

  const byStore = new Map<string, Row[]>();
  for (const r of rows) {
    const scheme = str(r[C.scheme]);
    if (!scheme || !SCHEMES[scheme] || !day(r[C.start])) continue;
    const name = str(r[C.store])!.toUpperCase();
    if (name.startsWith("VACANT")) continue;
    byStore.set(name, [...(byStore.get(name) ?? []), r]);
  }

  const names = [...tenantNames];
  const stores: StoreState[] = [];
  const rents: RentTerm[] = [];
  const attrs: ({ tenant: string } & Attrs)[] = [];
  for (const [store, list] of [...byStore.entries()].sort()) {
    list.sort((a, b) => day(a[C.start])!.localeCompare(day(b[C.start])!));
    const live = list.filter((r) => ["PRESENT", "FUTURE"].includes(str(r[C.timeline]) ?? ""));
    const end = list.map((r) => day(r[C.end]) ?? "").sort().at(-1)!;
    const last = [...list].reverse()[0];
    const tenantName = matchTenant(store, names);
    if (tenantName) attrs.push({ tenant: tenantName, ...attrsOf(live[0] ?? last) });
    if (!live.length && end < "2026-01-01") continue;

    // contracts: a lease year labelled TH 1 (or unnumbered) after an earlier row starts a new contract
    let contractStart: string | null = null;
    const starts: string[] = [];
    list.forEach((r, i) => {
      if (i === 0 || isContractStart(str(r[C.year]))) starts.push(day(r[C.start])!);
      if (!contractStart && ["PRESENT", "FUTURE"].includes(str(r[C.timeline]) ?? "")) contractStart = starts.at(-1)!;
    });
    const cur = list.find((r) => str(r[C.timeline]) === "PRESENT") ?? live[0] ?? [...list].reverse().find((r) => num(r[C.mr])) ?? list.at(-1)!;
    const scheme = SCHEMES[str(cur[C.scheme])!];
    const unitRows = live.length ? live : list;
    const units = new Map(unitRows.map((r) => [str(r[C.unit]) ?? "", num(r[C.sqm]) ?? 0]));
    const unit = [...units.keys()].filter(Boolean).sort().join(" / ");
    const tenant = scheme === "revenue_sharing" ? matchTenant(store, names) : store;
    const br = num(cur[C.br]);
    stores.push({
      store,
      tenant,
      units: unit,
      sqm: [...units.values()].reduce((a, b) => a + b, 0),
      scheme,
      status: live.length ? "active" : "ended",
      first_opened: starts[0],
      contract_start: contractStart ?? starts.at(-1)!,
      contract_type: (contractStart ?? starts[0]) > starts[0] ? "renewal" : "new",
      lease_end: end,
      monthly_rent: scheme === "revenue_sharing" ? null : num(cur[C.mr]),
      monthly_sc: num(cur[C.sc]),
      category: category(str(cur[C.cls]) ?? "", str(cur[C.theme]) ?? ""),
      zone: zone(unit),
      rent_terms: `${titleCase(str(cur[C.scheme])!)}${br ? `, Rp ${Math.round(br).toLocaleString("en-US")}/sqm/month` : ""}`,
      ...attrsOf(cur),
    });
    if (scheme !== "revenue_sharing") {
      const seen = new Set<string>();
      for (const r of list) {
        const k = `${day(r[C.start])}|${day(r[C.end])}`;
        if (seen.has(k) || !day(r[C.end]) || !num(r[C.mr])) continue;
        seen.add(k);
        const b = num(r[C.br]);
        rents.push({ tenant: store, label: str(r[C.year]), start_date: day(r[C.start])!, end_date: day(r[C.end])!, min_rent: num(r[C.mr])!, text: b ? `Rp ${Math.round(b).toLocaleString("en-US")}/sqm/month` : "" });
      }
    }
  }
  // lots right now; a store name starting with VACANT is an empty lot ("VACANT TO BE ..." = deal signed)
  const units: UnitRow[] = present.map((r) => {
    const store = str(r[C.store])!.toUpperCase();
    const vac = /^VACANT/.test(store) || str(r[C.scheme]) === "VACANT" || store === (str(r[C.unit]) ?? "").toUpperCase() || /^[A-Z]{1,3} - \d/.test(store);
    const a = attrsOf(r);
    return {
      unit: str(r[C.unit]) ?? store,
      zone_name: str(r[C.zone]),
      sqm: num(r[C.sqm]) ?? 0,
      store,
      tenant: vac ? null : matchTenant(store, names) ?? store,
      status: vac ? (/TO BE/.test(store) ? "upcoming" : "vacant") : "occupied",
      scheme: vac ? null : SCHEMES[str(r[C.scheme]) ?? ""] ?? null,
      start_date: day(r[C.start]),
      end_date: day(r[C.end]),
      monthly_rent: vac ? null : num(r[C.mr]),
      monthly_sc: vac ? null : num(r[C.sc]),
      counted: counted(r),
      ...(vac ? { ...a, theme: null, class_name: null, segment: null, retail_group: null, company: null, experience: null } : a),
    };
  });

  // tenancy history per lot: consecutive lease years of the same store on the same lot become one stay
  const stays = new Map<string, HistoryRow>();
  for (const r of rows) {
    const store = str(r[C.store])!.toUpperCase();
    const start = day(r[C.start]);
    if (!start || /^VACANT/.test(store) || !SCHEMES[str(r[C.scheme]) ?? ""]) continue;
    const unit = str(r[C.unit]) ?? "";
    const k = `${store}|${unit}`;
    const end = day(r[C.end]);
    const h = stays.get(k);
    if (!h) stays.set(k, { unit, zone_name: str(r[C.zone]), sqm: num(r[C.sqm]) ?? 0, store, theme: clean(str(r[C.theme])), scheme: SCHEMES[str(r[C.scheme])!], start_date: start, end_date: end });
    else {
      if (start < h.start_date) h.start_date = start;
      if (end && (!h.end_date || end > h.end_date)) h.end_date = end;
    }
  }

  return {
    report_date,
    stores,
    rents,
    units,
    history: [...stays.values()].sort((a, b) => a.start_date.localeCompare(b.start_date)),
    attrs,
    occupancy: { total_sqm: sumSqm(present), occupied_sqm: sumSqm(present) - sumSqm(vacant), vacant_units: vacant.filter(counted).length, occupied_units: present.filter((r) => counted(r) && !vacant.includes(r)).length },
  };
}

export function readRenewal(wb: ExcelJS.Workbook): RenewalRow[] {
  const out: RenewalRow[] = [];
  const ren = wb.getWorksheet("RENEWAL");
  if (!ren) throw new Error('The renewal file has no "RENEWAL" sheet.');
  for (const r of rowsOf(ren, 6)) {
    const store = str(r[3]);
    if (!store || typeof val(r[1]) !== "number") continue;
    out.push({ sheet: "renewal", store: store.toUpperCase(), unit: str(r[26]), scheme: str(r[33]), start_now: day(r[4]), end_now: day(r[5]), start_new: day(r[6]), end_new: day(r[7]), status: str(r[10]), remarks: str(r[11]), deal_rent: num(r[56]),
      deal_date: day(r[8]), termination_date: day(r[9]), deadline: day(r[13]), ontime: str(r[16]), final_deadline: day(r[18]), ontime_final: str(r[21]), sqm: num(r[27]) });
  }
  const nt = wb.getWorksheet("NEW TENANT");
  if (nt) {
    for (const r of rowsOf(nt, 6)) {
      const store = str(r[3]);
      if (!store || typeof val(r[1]) !== "number") continue;
      out.push({ sheet: "new_tenant", store: store.toUpperCase(), unit: str(r[12]), scheme: str(r[18]), start_now: null, end_now: null, start_new: day(r[5]), end_new: day(r[6]), status: str(r[19]), remarks: str(r[20]), deal_rent: num(r[39]) });
    }
  }
  return out;
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|\s)([a-z])/g, (_, p, c) => p + c.toUpperCase());
}

const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

export async function buildPayload(occFile: Buffer, renFile: Buffer, password: string, tenantNames: string[]): Promise<Payload> {
  const occ = readOccupancy(await openWorkbook(occFile, password), tenantNames);
  const ref = occ.report_date ?? new Date().toISOString().slice(0, 10);
  // keep renewal rows that still matter: open ones, and anything dated from the start of last year on
  const recent = `${Number(ref.slice(0, 4)) - 1}-01-01`;
  const renewals = readRenewal(await openWorkbook(renFile, password)).filter(
    (r) => !/DONE|CANCEL/i.test(r.status ?? "") || [r.end_now, r.start_new, r.end_new].some((d) => !!d && d >= recent),
  );
  return {
    report_date: occ.report_date,
    summary: {
      ...occ.occupancy,
      stores: occ.stores.filter((s) => s.status === "active").length,
      // leases ending within 6 months whose renewal is still in progress
      renewals_in_progress: renewals.filter((r) => r.sheet === "renewal" && /PROGRESS/i.test(r.status ?? "") && !!r.end_now && r.end_now >= ref && r.end_now <= addDays(ref, 183)).length,
    },
    stores: occ.stores,
    rents: occ.rents,
    renewals,
    units: occ.units,
    history: occ.history,
    attrs: occ.attrs,
  };
}
