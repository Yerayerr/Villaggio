// Villaggio floor plan, traced from the "Map & Directory" on the Villaggio website (edition 12/26).
// Positions and order follow that map ("flyer" below); each lot's width is scaled to its area in the
// occupancy database, so the plan reads like the map but stays proportional.
// Coordinates are SVG units. Lot ids are base lot numbers ("I-101", "F-031A"); a unit in the
// database that spans several lots ("I - 101, 102, 103") is drawn over all of them, so the plan
// keeps working when lots are merged or split in a later upload.

export type Box = { x: number; y: number; w: number; h: number; t?: string };
export type Slot = Box & { id: string; flyer: string | null };
export type FeatureKind = "gate" | "facility" | "play" | "wc" | "fountain";
export type Feature = Box & { kind: FeatureKind; key: string };

export const COMING_SOON = "Coming soon";
const CS = COMING_SOON;
const K = 0.22; // SVG units of frontage per m²
const D = 90; // depth of a shop row
const NY = 110; // north row top
const CY = 200; // corridor top
const SY = 280; // south row top (corridor bottom)

type One = [string, number, string?]; // lot id, m² (for width), store on the flyer
type Part = { h: number; lot?: One; f?: FeatureKind; key?: string };
// st: lots and facilities stacked in one column, corridor side first; h is the share of the depth
type Item = One | { s: [One, One] } | { st: Part[]; w: number } | { gap: number; f?: FeatureKind; key?: string; half?: boolean };

function row(x0: number, y: number, items: Item[], front: "bottom" | "top", slots: Slot[], feats: Feature[], opt: { t?: string; depth?: number; minW?: number } = {}) {
  const depth = opt.depth ?? D, minW = opt.minW ?? 16, t = opt.t;
  let x = x0;
  for (const it of items) {
    if (Array.isArray(it)) {
      const w = Math.max(minW, it[1] * K);
      slots.push({ id: it[0], flyer: it[2] ?? null, x, y, w, h: depth, t });
      x += w;
    } else if ("s" in it) {
      // two small lots stacked: the first faces the corridor
      const [a, b] = it.s, w = Math.max(minW, (a[1] + b[1]) * K), h = depth / 2;
      const fy = front === "bottom" ? y + h : y, by = front === "bottom" ? y : y + h;
      slots.push({ id: a[0], flyer: a[2] ?? null, x, y: fy, w, h, t }, { id: b[0], flyer: b[2] ?? null, x, y: by, w, h, t });
      x += w;
    } else if ("st" in it) {
      let d = 0; // depth used so far, from the corridor
      for (const p of it.st) {
        const h = p.h * depth, py = front === "bottom" ? y + depth - d - h : y + d;
        if (p.lot) slots.push({ id: p.lot[0], flyer: p.lot[2] ?? null, x, y: py, w: it.w, h, t });
        else if (p.f) feats.push({ kind: p.f, key: p.key ?? "", x, y: py, w: it.w, h, t });
        d += h;
      }
      x += it.w;
    } else {
      if (it.f) {
        const h = it.half ? depth / 2 : depth;
        feats.push({ kind: it.f, key: it.key ?? "", x, y: it.half && front === "bottom" ? y + depth - h : y, w: it.gap, h, t });
      }
      x += it.gap;
    }
  }
  return x;
}

function build() {
  const slots: Slot[] = [], feats: Feature[] = [];
  const add = (id: string, x: number, y: number, w: number, h: number, flyer: string | null = null, t?: string) => slots.push({ id, x, y, w, h, flyer, t });

  // West wing (Gate Milan)
  add("I-111", 20, 30, 130, 170 / 3, CS);
  add("I-110", 20, 30 + 170 / 3, 130, 170 / 3, CS);
  add("I-109", 20, 30 + 340 / 3, 130, 170 / 3, CS);
  feats.push({ kind: "gate", key: "Gate Milan", x: 24, y: 228, w: 70, h: 24 });
  add("I-001", 20, 290, 100, 110);
  add("I-001A", 120, 352, 56, 66, "Solaria");
  add("I-001B", 176, 360, 46, 58, CS);
  feats.push({ kind: "play", key: "play", x: 134, y: 288, w: 86, h: 56 });
  add("I-006", 240, 280, 22, 26, "Havaianas");
  add("I-006A", 262, 280, 18, 26, "Havaianas");
  add("I-007A", 280, 280, 25, 26, CS);
  add("I-007", 305, 280, 25, 26, "The Perfume Shop");
  add("I-005", 240, 306, 90, 34, "Imperial Kitchen & Dimsum");
  add("I-003", 240, 340, 90, 34, "Subway");
  add("I-002", 240, 374, 90, 34, "Gokana");
  feats.push({ kind: "facility", key: "office", x: 240, y: 410, w: 90, h: 30 });

  // North row, west to east: Gate Pisa, VIP lounge, up to Coach
  const n1 = row(150, NY, [
    ["I-108", 256, "Adidas"], ["I-107", 256, "Adidas"], ["I-106", 256, "Adidas"],
    ["I-105", 161, "Vans"],
    ["I-103", 134, "Puma"], ["I-102", 134, "Puma"], ["I-101", 134, "Puma"],
    ["I-101A", 81, "New Era"],
    { w: 34, st: [{ h: 0.5, lot: ["I-100", 73, "Keds"] }, { h: 0.25, lot: ["I-099A", 40, "Teazzi"] }, { h: 0.25, lot: ["I-099", 41, "Sour Sally"] }] },
    { gap: 40, f: "gate", key: "Gate Pisa" },
    ["I-098", 78, "Starbucks"], ["I-097", 78, "Starbucks"],
    ["I-096", 162, "Boots"],
    ["I-095", 161, "Cotton On"], ["I-093", 161, "Cotton On"],
    ["I-092", 241, "Hoops Indonesia"],
    ["I-091", 81, "Optik Melawai"],
    ["I-090", 121, "Under Armour"], ["I-089", 121, "Under Armour"],
    { w: 36, st: [{ h: 0.5, lot: ["I-088", 74, "Travelogue"] }, { h: 0.5, f: "facility", key: "vip" }] },
    { w: 52, st: [{ h: 0.72 }, { h: 0.28, f: "facility", key: "info" }] },
    { w: 34, st: [{ h: 0.5, lot: ["F-083", 70, "Guess Accessories"] }, { h: 0.5, f: "facility", key: "event" }] },
    ["F-082", 152, "Aldo"],
    ["F-081", 152, "Modinity Outlet"],
    ["F-080", 153, "Tommy Hilfiger"],
    ["F-079", 153, "Calvin Klein"],
    ["F-078", 112, "Kate Spade"], ["F-077", 112, "Kate Spade"],
    { s: [["F-076B", 38, "Braun Buffel"], ["F-076A", 37, CS]] },
  ], "bottom", slots, feats);

  // Gate Paris: Coach to the west, Michael Kors above the row to the east
  add("F-115", n1, 30, 60, CY - 30, "Coach");
  feats.push({ kind: "gate", key: "Gate Paris", x: n1 + 64, y: 30, w: 38, h: 74 });
  add("F-116", n1 + 106, 30, 100, NY - 30, "Michael Kors");
  feats.push({ kind: "facility", key: "welcome", x: n1 + 208, y: 30, w: 58, h: 24 });
  const n2 = row(n1 + 106, NY, [
    ["F-075", 74, "Primavera Galleria"], ["F-073", 74, "Primavera Galleria"],
    ["F-072", 153, CS],
    ["F-071", 153, "Bath & Body Works"],
    ["F-070", 152, "Jack Nicklaus & Jobb"],
    ["F-069", 152, "Bonia"],
    ["F-068", 152, "Manzone & Minimal"],
    ["F-067A", 81, "Ipanema"],
    ["F-067", 217, "Giordano"],
  ], "bottom", slots, feats);

  // Food Temptation kiosks along the wall that bends up to Gate Oxford
  const ANG = -35, kt = `rotate(${ANG} ${n2} ${NY})`;
  const kEnd = row(n2, NY, [
    ["F-066", 31, "Let's Go Gelato"], ["F-065", 29, "Dynamic Bakery"], ["F-063", 29, "Chatime"], ["F-062", 29, "Dcrepes"],
  ], "bottom", slots, feats, { t: kt, depth: 44, minW: 24 });
  feats.push({ kind: "gate", key: "Gate Oxford", x: kEnd + 6, y: NY, w: 76, h: 24, t: kt });

  // South row, west to east: Skechers to Gate Lyon, then Kidz Station to Timezone
  const s1 = row(330, SY, [
    ["I-008", 161, "Skechers"], ["I-009", 161, "Skechers"], ["I-010", 161, "Skechers"],
    ["I-011A", 162, "New Balance"], ["I-011", 161, "Converse"], ["I-011B", 162, "Crocs"],
    ["I-012", 161, "Reebok"], ["I-015", 161, "Staccato"], ["I-016", 161, "Steve Madden"], ["I-017", 161, "Melissa"],
    ["I-018", 131, "Charles & Keith"], ["I-019", 153, "Asics"], ["I-020", 154, "Levi's"], ["I-021", 109, "Pedro"],
    ["I-022", 153, "The Palace"],
    ["F-023", 153, "Hoka"], ["F-025", 153, "Nike"], ["F-026", 154, "Timberland"], 
    { w: 24, st: [{ h: 0.68, lot: ["F-027", 61, "Optik Tunggal"] }, { h: 0.32, f: "wc", key: "wc" }] },
    ["F-028", 152, CS], ["F-029", 161, CS],
    ["F-030", 161, "Lacoste"], ["F-031A", 161, "Lacoste"],
    ["F-031", 161, "Furla"], ["F-031B", 161, "Aigner"], ["F-032", 81, "Geox"], ["F-033", 161, CS],
    ["F-035", 162, "Marks & Spencer"], ["F-036", 162, "Marks & Spencer"],
    ["F-037", 162, "Baleno"], ["F-038", 161, "Hush Puppies"],
    { s: [["F-039A", 41, "Kipling"], ["F-039B", 41, "Wacoal"]] },
    ["F-050", 72, "Fossil"],
    { gap: 40, f: "gate", key: "Gate Lyon" },
    ["F-052", 77, "Kidz Station"], ["F-053", 77, "Kidz Station"],
    ["F-055", 161, "Babyz Station"],
    ["F-056", 162, "Timezone"], ["F-057", 162, "Timezone"],
  ], "top", slots, feats);

  // Starbucks outdoor seating sits in the corridor in front of the store
  const sb = slots.filter((s) => s.id === "I-098" || s.id === "I-097");
  add("I-097-OUT", sb[0].x, CY + 2, sb[1].x + sb[1].w - sb[0].x, 16, "Starbucks");

  // Food Temptation hall: the outer wall runs from Gate Oxford down to the east end. The map shows the
  // stalls along that wall but not which stall is where, so they are placed in lot number order.
  const W = 1880, right = W - 10, bottom = SY + D;
  const turn = (ox: number, oy: number, deg: number) => (dx: number, dy: number) => { const a = (deg * Math.PI) / 180; return [ox + dx * Math.cos(a) - dy * Math.sin(a), oy + dx * Math.sin(a) + dy * Math.cos(a)]; };
  const kiosk = turn(n2, NY, ANG), len = kEnd - n2, [ax, ay] = kiosk(0, 44), [bx, by] = kiosk(len, 44), [ox, oy] = kiosk(len + 84, 0);
  const wallEnd = 194, wallAng = (Math.atan2(wallEnd - oy, right - ox) * 180) / Math.PI, wallLen = Math.hypot(right - ox, wallEnd - oy), wt = `rotate(${wallAng} ${ox} ${oy})`;
  const hall = [[n2, CY], [ax, ay], [bx, by], [ox, oy], [right, wallEnd], [right, bottom], [s1, bottom], [s1, SY], [n2, SY]]
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const FD = 38; // stall depth
  const strip = (fc: One[], from: number, to: number, put: (id: string, a: number, l: number, name: string | null) => void) => {
    const tot = fc.reduce((a, f) => a + f[1], 0);
    let a = from;
    for (const [id, m2, name] of fc) { const l = (m2 / tot) * (to - from); put(id, a, l, name ?? null); a += l; }
  };
  feats.push({ kind: "wc", key: "wc", x: ox + 62, y: oy, w: 40, h: FD, t: wt });
  strip([["FC-01", 22.5, "Java Kitchen"], ["FC-02", 21.3, "Kwetiau 28 Aho"], ["FC-03", 52.9, "Hokben"], ["FC-05", 34.8, "MM Juice"]], 104, wallLen - 30, (id, a, l, name) => add(id, ox + a, oy, l, FD, name, wt));
  strip([["FC-06", 21.4, "Hong Tang Hong Kong"], ["FC-07", 21.5, "Baso A Fung"], ["FC-08", 22.8, "Wingstop"]], wallEnd + 22, bottom - 36 - FD, (id, a, l, name) => add(id, right - 74, a, 74, l, name));
  strip([["FC-09", 30, "Yoshinoya"], ["FC-10", 30, "Yoshinoya"], ["FC-11", 21.4, "Pepper Lunch"], ["FC-12", 21.4, "Pepper Lunch"]], s1 + 70, right, (id, a, l, name) => add(id, a, bottom - 36 - FD, l, FD, name));
  feats.push({ kind: "wc", key: "wcPray", x: s1 + 6, y: bottom - 34, w: 112, h: 34 });
  const carts: One[] = [["IC-01", 0, "Susu Mbok Darmi"], ["IC-02", 0, "Hop Hop"], ["IC-03", 0, "Dum Dum"], ["IC-05", 0, "Pika Piku"]];
  carts.forEach(([id, , name], i) => add(id, s1 + 62 + i * 27, 182, 24, 24, name ?? null));
  add("K-01", s1 + 62, 214, 24, 20);
  add("ATM-1", s1 + 89, 214, 20, 20);
  add("ATM-2", s1 + 112, 214, 20, 20);

  // stops outside the gates
  feats.push({ kind: "facility", key: "ev", x: 0, y: 150, w: 18, h: 30 });
  const lyon = feats.find((f) => f.key === "Gate Lyon")!;
  feats.push({ kind: "facility", key: "shuttle", x: lyon.x - 8, y: bottom + 4, w: 56, h: 20 });

  // fountains along the corridor
  for (const x of [514, n1 + 83, n2 - 40]) feats.push({ kind: "fountain", key: "fountain", x: x - 6, y: CY + 34, w: 12, h: 12 });

  const corridor: Box = { x: 20, y: CY, w: n2 - 20, h: SY - CY };
  const zoneLabels = [
    { key: "ITALIAN COLONIAL", x: 690, y: CY + 44 },
    { key: "FRENCH COLONIAL", x: 1330, y: CY + 44 },
    { key: "FOOD TEMPTATION", x: s1 + 108, y: 136 },
  ];
  const pisa = feats.find((f) => f.key === "Gate Pisa")!, east = slots.find((s) => s.id === "F-083")!;
  // x positions the future phase lines up with (lib/expansion.ts)
  const anchors = { pisa: pisa.x, pisaEnd: pisa.x + pisa.w, eastRow: east.x, paris: n1 + 64, parisEnd: n1 + 102, mkEnd: n1 + 266, oxford: n2 };
  return { W, H: 450, slots, feats, hall, corridor, zoneLabels, anchors };
}

export const PLAN = build();
const BY_ID = new Map(PLAN.slots.map((s) => [s.id, s]));

/** base lot ids in a unit label: "I - 101, 102, 103" -> I-101, I-102, I-103; "F - 030 & F - 031 A" -> F-030, F-031A */
export function slotIds(unit: string): string[] {
  const u = unit.toUpperCase().trim();
  const prefix = u.match(/^[A-Z]+/)?.[0] ?? "";
  if (/\bOUT\b/.test(u)) { const n = u.match(/\d+/)?.[0]; return n ? [`${prefix}-${n}-OUT`] : []; }
  const ids: string[] = [];
  for (const m of u.matchAll(/(?:([A-Z]+)\s*-\s*)?(\d+)\s*([A-Z])?(?![A-Z0-9])/g)) ids.push(`${m[1] ?? prefix}-${m[2]}${m[3] ?? ""}`);
  return ids;
}

/** plan slots that a unit covers */
export const slotsOf = (unit: string) => slotIds(unit).map((id) => BY_ID.get(id)).filter((s): s is Slot => !!s);

/** stores the flyer shows on a unit's lots */
export const flyerOf = (unit: string) => [...new Set(slotsOf(unit).map((s) => s.flyer).filter((f): f is string => !!f))];

export type FlyerStatus = "closed" | "new" | "same" | "vacant" | "none";
const nameKey = (s: string) =>
  s.toUpperCase().replace(/^VACANT\s*(TO BE|EX)\s*/, "").replace(/^THE\s+/, "").replace(/[^A-Z0-9 ]/g, "").trim().split(/\s+/)[0] ?? "";

/** how a unit compares with the flyer: closed (flyer store gone), new (different store), same, vacant (still coming soon) */
export function flyerStatus(store: string, status: string, flyer: string[]): FlyerStatus {
  if (!flyer.length) return "none";
  const stores = flyer.filter((f) => f !== COMING_SOON);
  if (status === "vacant") return stores.length ? "closed" : "vacant";
  const k = nameKey(store);
  return stores.some((f) => nameKey(f) === k) ? "same" : "new";
}
