"use client";
import { useMemo, useState } from "react";
import { groupLabel, titleCase } from "@/lib/format";
import { PLAN, flyerStatus, slotsOf, type Box, type Feature, type FlyerStatus } from "@/lib/floorplan";
import { FUTURE, type Future, type PlanView } from "@/lib/expansion";

export type LotView = {
  unit: string;
  zone: string;
  sqm: number;
  store: string;
  status: "occupied" | "vacant" | "upcoming";
  scheme: string | null;
  theme: string | null;
  className: string | null;
  group: string | null;
  start: string | null;
  end: string | null;
  rent: string | null;
  sc: string | null;
  changed: boolean;
  schemeChange?: boolean; // lease ended on paper only, the store stays
  history: { store: string; from: string; to: string | null }[];
};

type L = {
  colorBy: string; by: Record<string, string>; vacant: string; upcoming: string; other: string;
  ends6: string; ends12: string; later: string; lotHistory: string; zones: Record<string, string>;
  themes: Record<string, string>; schemes: Record<string, string>; changedSince: string; rent: string; sc: string; lease: string; sqm: string;
  flyer: Record<FlyerStatus, string>; onFlyer: string; notOnMap: string; zoom: string; places: Record<string, string>;
  future: { show: string; views: Record<PlanView, string>; next: string; labels: Record<string, string>; blocks: Record<string, string>; notes: Record<PlanView, string> };
};

type Mode = "theme" | "scheme" | "expiry" | "group" | "flyer";
const THEME_C: Record<string, string> = { "FASHION & LIFESTYLE": "#2f855a", "FOOD & BEVERAGE": "#e8a33d", "LEISURE & ENTERTAINMENT": "#8b6fd6", SERVICES: "#3f8fd2" };
const SCHEME_C: Record<string, string> = { revenue_sharing: "#1f6b45", stepped: "#4fa774", flat: "#7cc4a0", flat_short: "#b9dfc9" };
const GROUP_C: Record<string, string> = { MAP: "#c0392b", Erajaya: "#2563eb", Boga: "#d97706", Kanmo: "#7c3aed", Ismaya: "#db2777" };
const FLYER_C: Record<FlyerStatus, string> = { closed: "#dc2626", new: "#2f855a", same: "#cdd6d1", vacant: "url(#hatch)", none: "#cdd6d1" };
const ZONE_ORDER = ["ITALIAN COLONIAL", "FRENCH COLONIAL", "FOOD TEMPTATION", "OTHER"];
const ZOOMS = [1, 1.75, 2.5];

type Placed = { lot: LotView; boxes: Box[]; flyer: string[]; fs: FlyerStatus };

const isDark = (hex: string) => {
  const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.55;
};

/** one or two lines of text fitted into a box, turned upright when the box is tall and narrow */
function BoxText({ b, lines, color, big }: { b: Box; lines: string[]; color: string; big?: boolean }) {
  const vertical = b.h > b.w * 1.15 && b.w < 70;
  const len = (vertical ? b.h : b.w) - 6, cross = vertical ? b.w : b.h;
  if (cross < 11 || len < 10) return null;
  const fs = big && cross > 50 ? 13 : cross >= 24 ? 10.5 : cross >= 16 ? 9.5 : 8;
  const fit = (s: string, size: number) => { const n = Math.floor(len / (size * 0.56)); return s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s; };
  const shown = cross >= 30 ? lines : lines.slice(0, 1);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return (
    <g transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined} fill={color} pointerEvents="none">
      {shown.map((s, i) => {
        const size = i ? Math.min(8.5, fs) : fs;
        const off = shown.length > 1 ? (i ? 0.62 : -0.55) * (fs + 1) : 0;
        return <text key={i} x={cx} y={cy + off} textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight={i ? 400 : 600} opacity={i ? 0.8 : 1}>{fit(s, size)}</text>;
      })}
    </g>
  );
}

function FeatureShape({ f, label }: { f: Feature; label: string }) {
  if (f.kind === "fountain") return <circle cx={f.x + f.w / 2} cy={f.y + f.h / 2} r={f.w / 2} fill="#93c5fd" stroke="#fff" strokeWidth={1.5}><title>{label}</title></circle>;
  const gate = f.kind === "gate";
  const fill = gate ? "#6b5a48" : "#ecd77a";
  return (
    <g transform={f.t}>
      <rect x={f.x + 1} y={f.y + 1} width={f.w - 2} height={f.h - 2} rx={f.kind === "play" ? 16 : 4} fill={fill}><title>{label}</title></rect>
      <BoxText b={f} lines={[label]} color={gate ? "#fff" : "#5a4a1c"} />
    </g>
  );
}

/** the next phase, drawn around today's plan */
function FutureShapes({ f, l }: { f: Future; l: L["future"] }) {
  return (
    <g>
      <path d={f.road} fill="none" stroke="#d9dcda" strokeWidth={44} />
      {f.streets.map((b, i) => <rect key={"s" + i} x={b.x} y={b.y} width={b.w} height={b.h} fill="#f3f1ea" />)}
      {f.parking.map((b, i) => <rect key={"p" + i} x={b.x} y={b.y} width={b.w} height={b.h} rx={6} fill="none" stroke="#9aa5a0" strokeWidth={1.4} strokeDasharray="3 5" />)}
      {f.blocks.map((b, i) => (
        <g key={"b" + i}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={4} fill="#f3d9df" stroke="#a83a55" strokeWidth={1.8} strokeDasharray="7 4"><title>{`${l.next} · ${l.blocks[b.label ?? ""] ?? ""}`}</title></rect>
          {Array.from({ length: (b.split ?? 1) - 1 }, (_, n) => { const x = b.x + ((n + 1) * b.w) / b.split!; return <line key={n} x1={x} x2={x} y1={b.y + 3} y2={b.y + b.h - 3} stroke="#d9a3b0" strokeWidth={1} />; })}
        </g>
      ))}
      {f.dome && <circle cx={f.dome.x} cy={f.dome.y} r={f.dome.r} fill="#dbeaf0" stroke="#a83a55" strokeWidth={1.8} strokeDasharray="7 4" />}
      {f.labels.map((t, i) => <text key={"t" + i} x={t.x} y={t.y} textAnchor="middle" dominantBaseline="central" fontSize={t.size ?? 16} fontWeight={600} fill={t.key === "road" || t.key === "parking" ? "#5b6661" : "#8a2a43"} transform={t.rot ? `rotate(${t.rot} ${t.x} ${t.y})` : undefined}>{l.labels[t.key]}</text>)}
    </g>
  );
}

export default function MallLayout({ lots, l, today, lang }: { lots: LotView[]; l: L; today: string; lang: "en" | "id" }) {
  const [mode, setMode] = useState<Mode>("theme");
  const [sel, setSel] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0);
  const [view, setView] = useState<PlanView>("today");
  const fut = view === "today" ? null : FUTURE[view];
  const vb = fut ? fut.view : { x: 0, y: 0, w: PLAN.W, h: PLAN.H };
  const plus = (d: number) => new Date(Date.parse(today) + d * 864e5).toISOString().slice(0, 10);
  const in6 = plus(183), in12 = plus(365);
  const fmtDate = (iso: string | null) => (iso ? new Date(iso + "T00:00:00Z").toLocaleDateString(lang === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–");
  const title = titleCase;

  // one entry per unit code (the database can list one unit on two rows)
  const merged = useMemo(() => {
    const m = new Map<string, LotView>();
    for (const u of lots) {
      const p = m.get(u.unit);
      if (!p) { m.set(u.unit, { ...u }); continue; }
      const big = u.sqm > p.sqm ? u : p;
      m.set(u.unit, { ...big, sqm: Math.round((p.sqm + u.sqm) * 100) / 100, status: p.status === "occupied" || u.status === "occupied" ? "occupied" : big.status, changed: p.changed || u.changed });
    }
    return [...m.values()];
  }, [lots]);

  const { placed, off } = useMemo(() => {
    const placed: Placed[] = [], off: LotView[] = [];
    for (const lot of merged) {
      const ss = slotsOf(lot.unit);
      if (!ss.length) { off.push(lot); continue; }
      const groups = new Map<string, Box[]>();
      for (const s of ss) groups.set(s.t ?? "", [...(groups.get(s.t ?? "") ?? []), s]);
      const boxes: Box[] = [];
      for (const [t, g] of groups) {
        const x = Math.min(...g.map((s) => s.x)), y = Math.min(...g.map((s) => s.y));
        const w = Math.max(...g.map((s) => s.x + s.w)) - x, h = Math.max(...g.map((s) => s.y + s.h)) - y;
        // lots that are not side by side are drawn one by one
        if (w * h > 1.3 * g.reduce((a, s) => a + s.w * s.h, 0)) boxes.push(...g.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h, t: t || undefined })));
        else boxes.push({ x, y, w, h, t: t || undefined });
      }
      const flyer = [...new Set(ss.map((s) => s.flyer).filter((f): f is string => !!f))];
      placed.push({ lot, boxes, flyer, fs: lot.schemeChange ? "same" : flyerStatus(lot.store, lot.status, flyer) });
    }
    return { placed, off };
  }, [merged]);

  const color = (p: { lot: LotView; fs: FlyerStatus }) => {
    const u = p.lot;
    if (mode === "flyer") return FLYER_C[p.fs === "none" && u.status === "vacant" ? "vacant" : p.fs];
    if (u.status === "vacant") return "url(#hatch)";
    if (u.status === "upcoming") return "#cfe3f7";
    if (mode === "theme") return THEME_C[u.theme ?? ""] ?? "#9aa5a0";
    if (mode === "scheme") return SCHEME_C[u.scheme ?? ""] ?? "#9aa5a0";
    if (mode === "group") return GROUP_C[u.group ?? ""] ?? "#cdd6d1";
    if (!u.end) return "#9aa5a0";
    return u.end <= in6 ? "#dc2626" : u.end <= in12 ? "#f59e0b" : "#2f855a";
  };
  const swatch = (c: string) => (c === "url(#hatch)" ? "repeating-linear-gradient(135deg,#e6e9e7 0 3px,#c9d0cc 3px 5px)" : c);
  const legend: [string, string][] =
    mode === "theme" ? Object.entries(THEME_C).map(([k, c]) => [l.themes[k] ?? k, c])
    : mode === "scheme" ? Object.entries(SCHEME_C).map(([k, c]) => [l.schemes[k] ?? k, c])
    : mode === "group" ? [...Object.entries(GROUP_C), [l.other, "#cdd6d1"]] as [string, string][]
    : mode === "flyer" ? (["closed", "new", "same", "vacant"] as FlyerStatus[]).map((k) => [l.flyer[k], FLYER_C[k]])
    : [[l.ends6, "#dc2626"], [l.ends12, "#f59e0b"], [l.later, "#2f855a"]];

  const zoneStats = useMemo(() => ZONE_ORDER.map((z) => {
    const zl = merged.filter((u) => u.zone === z);
    const total = zl.reduce((a, u) => a + u.sqm, 0), vac = zl.filter((u) => u.status !== "occupied").reduce((a, u) => a + u.sqm, 0);
    return { z, total, occ: total ? 1 - vac / total : 0 };
  }).filter((z) => z.total > 0), [merged]);

  const selP = placed.find((p) => p.lot.unit === sel) ?? (off.find((u) => u.unit === sel) ? { lot: off.find((u) => u.unit === sel)!, boxes: [], flyer: [], fs: "none" as FlyerStatus } : null);
  const name = (u: LotView) => (u.status === "occupied" ? title(u.store) : u.status === "upcoming" ? "→ " + title(u.store.replace(/^VACANT\s*TO BE\s*/i, "")) : l.vacant);
  const solid = (c: string) => (c.startsWith("url") ? "#e6e9e7" : c);

  return (
    <div className="mall">
      <div className="mall-tools">
        <span className="muted small">{l.future.show}</span>
        {(["today", "new", "old"] as const).map((k) => (
          <button key={k} className={"chip" + (view === k ? " chip-on" : "")} aria-pressed={view === k} onClick={() => setView(k)}>{l.future.views[k]}</button>
        ))}
      </div>
      <div className="mall-tools">
        <span className="muted small">{l.colorBy}</span>
        {(["theme", "scheme", "expiry", "group", "flyer"] as const).map((k) => (
          <button key={k} className={"chip" + (mode === k ? " chip-on" : "")} onClick={() => setMode(k)}>{l.by[k]}</button>
        ))}
        <span className="mall-zoom">
          <span className="muted small">{l.zoom}</span>
          {ZOOMS.map((z, i) => <button key={z} className={"chip chip-sm" + (zoom === i ? " chip-on" : "")} onClick={() => setZoom(i)}>{i ? `${z}×` : "1×"}</button>)}
        </span>
      </div>
      <div className="mall-legend">
        {legend.map(([n, c]) => <span key={n}><i style={{ background: swatch(c) }} />{n}</span>)}
        {mode !== "flyer" && <><span><i style={{ background: swatch("url(#hatch)") }} />{l.vacant}</span><span><i style={{ background: "#cfe3f7", outline: "1.5px dashed #3b82f6", outlineOffset: -1.5 }} />{l.upcoming}</span></>}
        {fut && <span><i style={{ background: "#f3d9df", outline: "1.5px dashed #a83a55", outlineOffset: -1.5 }} />{l.future.next}</span>}
        {lots.some((u) => u.changed) && <span><i className="chg" />{l.changedSince}</span>}
      </div>

      <div className="plan-wrap">
        <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="plan" style={{ width: `${ZOOMS[zoom] * 100}%` }} role="img" aria-label="Villaggio floor plan">
          <defs>
            <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill="#e6e9e7" /><line x1="0" y1="0" x2="0" y2="7" stroke="#c9d0cc" strokeWidth="3" />
            </pattern>
          </defs>
          {fut && <FutureShapes f={fut} l={l.future} />}
          <rect x={PLAN.corridor.x} y={PLAN.corridor.y} width={PLAN.corridor.w} height={PLAN.corridor.h} fill="#f3f1ea" />
          <polygon points={PLAN.hall} fill="#f6efd2" />
          {PLAN.zoneLabels.map((z) => {
            // the Food Temptation hall is narrow, so its name goes on two lines
            const words = (l.zones[z.key] ?? z.key).toUpperCase().split(" ");
            const lines = z.key === "FOOD TEMPTATION" ? words : [words.join(" ")];
            return <text key={z.key} x={z.x} y={z.y} textAnchor="middle" className="plan-zone">{lines.map((w, i) => <tspan key={i} x={z.x} dy={i ? 16 : 0}>{w}</tspan>)}</text>;
          })}
          {PLAN.feats.map((f, i) => <FeatureShape key={i} f={f} label={l.places[f.key] ?? f.key} />)}
          {placed.map((p) => {
            const c = color(p), on = sel === p.lot.unit, u = p.lot;
            const big = p.boxes.length === 1 && p.boxes[0].w >= 100 && p.boxes[0].h >= 60;
            return (
              <g key={u.unit} className="plan-lot" onClick={() => setSel(on ? null : u.unit)}>
                {p.boxes.map((b, i) => (
                  <g key={i} transform={b.t}>
                    <rect x={b.x + 0.75} y={b.y + 0.75} width={Math.max(1, b.w - 1.5)} height={Math.max(1, b.h - 1.5)} rx={2.5} fill={c}
                      stroke={on ? "#111" : u.changed ? "#111" : u.status === "upcoming" && mode !== "flyer" ? "#3b82f6" : "none"}
                      strokeWidth={on ? 2.5 : u.changed ? 1.8 : 1.4} strokeDasharray={u.status === "upcoming" && !on && mode !== "flyer" ? "4 3" : undefined}>
                      <title>{`${u.unit} · ${title(u.store)} · ${u.sqm.toLocaleString()} ${l.sqm}`}</title>
                    </rect>
                    {i === 0 && <BoxText b={b} lines={[name(u), u.unit.replace(/\s+/g, " ")]} color={isDark(solid(c)) ? "#fff" : "#1f2a24"} big={big} />}
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      {fut && <p className="small" style={{ margin: "10px 0 0" }}>{l.future.notes[view]}</p>}
      <div className="mall-foot">
        <span className="muted tiny">{zoneStats.map((z) => `${l.zones[z.z] ?? title(z.z)} ${Math.round(z.total).toLocaleString()} ${l.sqm} · ${Math.round(z.occ * 100)}%`).join("   ·   ")}</span>
        {off.length > 0 && (
          <span className="tiny">
            <span className="muted">{l.notOnMap}: </span>
            {off.map((u) => <button key={u.unit} className="chip chip-sm" onClick={() => setSel(u.unit)}>{u.unit} {name(u)}</button>)}
          </span>
        )}
      </div>

      {selP && (() => {
        const s = selP.lot;
        return (
          <div className="lot-panel">
            <div>
              <div className="lot-panel-h"><span className="dot" style={{ background: swatch(color(selP)) }} /><b>{title(s.store)}</b><button className="lot-close" onClick={() => setSel(null)} aria-label="Close">×</button></div>
              <div className="muted small">{s.unit} · {l.zones[s.zone] ?? title(s.zone)} · {s.sqm.toLocaleString()} {l.sqm}</div>
              <dl>
                {s.theme && <><dt>{l.by.theme}</dt><dd>{l.themes[s.theme] ?? title(s.theme)}{s.className ? ` · ${title(s.className)}` : ""}</dd></>}
                {s.scheme && <><dt>{l.by.scheme}</dt><dd>{l.schemes[s.scheme] ?? s.scheme}</dd></>}
                {s.group && <><dt>{l.by.group}</dt><dd>{groupLabel(s.group)}</dd></>}
                {s.status === "occupied" && <><dt>{l.lease}</dt><dd>{fmtDate(s.start)} – {fmtDate(s.end)}</dd></>}
                {s.rent && <><dt>{l.rent}</dt><dd>{s.rent}</dd></>}
                {s.sc && <><dt>{l.sc}</dt><dd>{s.sc}</dd></>}
                {selP.flyer.length > 0 && <><dt>{l.onFlyer}</dt><dd>{selP.flyer.join(", ")}{selP.fs !== "none" && selP.fs !== "same" ? ` · ${l.flyer[selP.fs]}` : ""}</dd></>}
              </dl>
            </div>
            {s.history.length > 0 && (
              <div>
                <div className="lot-panel-sub">{l.lotHistory}</div>
                <ul className="lot-hist">
                  {s.history.map((h, i) => <li key={i}><b>{title(h.store)}</b><span className="muted tiny">{fmtDate(h.from)} – {h.to ? fmtDate(h.to) : "…"}</span></li>)}
                </ul>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
