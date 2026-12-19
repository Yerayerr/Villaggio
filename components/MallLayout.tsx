"use client";
import { useMemo, useState } from "react";
import { groupLabel, titleCase } from "@/lib/format";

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
  history: { store: string; from: string; to: string | null }[];
};

type L = {
  colorBy: string; by: Record<string, string>; vacant: string; upcoming: string; other: string;
  ends6: string; ends12: string; later: string; lotHistory: string; zones: Record<string, string>;
  themes: Record<string, string>; schemes: Record<string, string>; changedSince: string; rent: string; sc: string; lease: string; sqm: string;
};

const THEME_C: Record<string, string> = { "FASHION & LIFESTYLE": "#2f855a", "FOOD & BEVERAGE": "#e8a33d", "LEISURE & ENTERTAINMENT": "#8b6fd6", SERVICES: "#3f8fd2" };
const SCHEME_C: Record<string, string> = { revenue_sharing: "#1f6b45", stepped: "#4fa774", flat: "#7cc4a0", flat_short: "#b9dfc9" };
const GROUP_C: Record<string, string> = { MAP: "#c0392b", Erajaya: "#2563eb", Boga: "#d97706", Kanmo: "#7c3aed", Ismaya: "#db2777" };
const ZONE_ORDER = ["ITALIAN COLONIAL", "FRENCH COLONIAL", "FOOD TEMPTATION", "OTHER"];

const lotKey = (u: string) => {
  const m = u.match(/^([A-Z]+)\s*-?\s*(\d+)\s*([A-Z]?)/i);
  return m ? `${m[1].padEnd(4, " ")}${m[2].padStart(4, "0")}${m[3]}` : u;
};

export default function MallLayout({ lots, l, today, lang }: { lots: LotView[]; l: L; today: string; lang: "en" | "id" }) {
  const [mode, setMode] = useState<"theme" | "scheme" | "expiry" | "group">("theme");
  const [sel, setSel] = useState<LotView | null>(null);
  const plus = (d: number) => new Date(Date.parse(today) + d * 864e5).toISOString().slice(0, 10);
  const in6 = plus(183), in12 = plus(365);
  const fmtDate = (iso: string | null) => (iso ? new Date(iso + "T00:00:00Z").toLocaleDateString(lang === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–");
  const title = titleCase;

  const color = (u: LotView) => {
    if (u.status === "vacant") return "#e3e7e4";
    if (u.status === "upcoming") return "#cfe3f7";
    if (mode === "theme") return THEME_C[u.theme ?? ""] ?? "#9aa5a0";
    if (mode === "scheme") return SCHEME_C[u.scheme ?? ""] ?? "#9aa5a0";
    if (mode === "group") return GROUP_C[u.group ?? ""] ?? "#c7d2cc";
    if (!u.end) return "#9aa5a0";
    return u.end <= in6 ? "#dc2626" : u.end <= in12 ? "#f59e0b" : "#2f855a";
  };
  const legend: [string, string][] =
    mode === "theme" ? Object.entries(THEME_C).map(([k, c]) => [l.themes[k] ?? k, c])
    : mode === "scheme" ? Object.entries(SCHEME_C).map(([k, c]) => [l.schemes[k] ?? k, c])
    : mode === "group" ? [...Object.entries(GROUP_C), [l.other, "#c7d2cc"]] as [string, string][]
    : [[l.ends6, "#dc2626"], [l.ends12, "#f59e0b"], [l.later, "#2f855a"]];

  const zones = useMemo(() => {
    const m = new Map<string, LotView[]>();
    for (const u of lots) m.set(u.zone, [...(m.get(u.zone) ?? []), u]);
    for (const list of m.values()) list.sort((a, b) => lotKey(a.unit).localeCompare(lotKey(b.unit)));
    return ZONE_ORDER.filter((z) => m.has(z)).map((z) => ({ z, lots: m.get(z)! }));
  }, [lots]);

  return (
    <div className="mall">
      <div className="mall-tools">
        <span className="muted small">{l.colorBy}</span>
        {(["theme", "scheme", "expiry", "group"] as const).map((k) => (
          <button key={k} className={"chip" + (mode === k ? " chip-on" : "")} onClick={() => setMode(k)}>{l.by[k]}</button>
        ))}
        <span className="mall-legend">
          {legend.map(([n, c]) => <span key={n}><i style={{ background: c }} />{n}</span>)}
          <span><i style={{ background: "#e3e7e4" }} />{l.vacant}</span>
          <span><i style={{ background: "#cfe3f7" }} />{l.upcoming}</span>
          {lots.some((u) => u.changed) && <span><i className="chg" />{l.changedSince}</span>}
        </span>
      </div>
      <div className="mall-body">
        <div className="mall-zones">
          {zones.map(({ z, lots: zl }) => {
            const total = zl.reduce((a, u) => a + u.sqm, 0);
            const vac = zl.filter((u) => u.status !== "occupied").reduce((a, u) => a + u.sqm, 0);
            return (
              <section key={z} className="zone">
                <div className="zone-h"><b>{l.zones[z] ?? title(z)}</b> <span className="muted tiny">{Math.round(total).toLocaleString()} {l.sqm} · {Math.round((1 - vac / total) * 100)}%</span></div>
                <div className="lots">
                  {zl.map((u, i) => (
                    <button
                      key={u.unit + i}
                      className={"lot" + (u.status !== "occupied" ? " lot-" + u.status : "") + (sel === u ? " lot-sel" : "") + (u.changed ? " lot-chg" : "")}
                      style={{ flex: `${Math.max(u.sqm, 12)} 1 ${Math.max(46, u.sqm * 0.42)}px`, background: color(u) }}
                      title={`${u.unit} · ${title(u.store)} · ${u.sqm} ${l.sqm}`}
                      onClick={() => setSel(u)}
                    >
                      <span className="lot-name">{u.status === "occupied" ? title(u.store) : u.status === "upcoming" ? title(u.store.replace(/^VACANT\s*TO BE\s*/i, "→ ")) : l.vacant}</span>
                      <span className="lot-unit">{u.unit}</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        <aside className="lot-panel">
          {sel ? (
            <>
              <div className="lot-panel-h"><span className="dot" style={{ background: color(sel) }} /><b>{sel.status === "occupied" ? title(sel.store) : title(sel.store)}</b></div>
              <div className="muted small">{sel.unit} · {l.zones[sel.zone] ?? title(sel.zone)} · {sel.sqm.toLocaleString()} {l.sqm}</div>
              <dl>
                {sel.theme && <><dt>{l.by.theme}</dt><dd>{l.themes[sel.theme] ?? title(sel.theme)}{sel.className ? ` · ${title(sel.className)}` : ""}</dd></>}
                {sel.scheme && <><dt>{l.by.scheme}</dt><dd>{l.schemes[sel.scheme] ?? sel.scheme}</dd></>}
                {sel.group && <><dt>{l.by.group}</dt><dd>{groupLabel(sel.group)}</dd></>}
                {sel.status === "occupied" && <><dt>{l.lease}</dt><dd>{fmtDate(sel.start)} – {fmtDate(sel.end)}</dd></>}
                {sel.rent && <><dt>{l.rent}</dt><dd>{sel.rent}</dd></>}
                {sel.sc && <><dt>{l.sc}</dt><dd>{sel.sc}</dd></>}
              </dl>
              {sel.history.length > 0 && (
                <>
                  <div className="lot-panel-sub">{l.lotHistory}</div>
                  <ul className="lot-hist">
                    {sel.history.map((h, i) => <li key={i}><b>{title(h.store)}</b><span className="muted tiny">{fmtDate(h.from)} – {h.to ? fmtDate(h.to) : "…"}</span></li>)}
                  </ul>
                </>
              )}
            </>
          ) : (
            <div className="muted small">{lots.length} lots · {lots.filter((u) => u.status !== "occupied").length} {l.vacant.toLowerCase()}</div>
          )}
        </aside>
      </div>
    </div>
  );
}
