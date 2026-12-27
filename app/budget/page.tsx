import Shell from "@/components/Shell";
import Actions from "@/components/Actions";
import FilterSelect from "@/components/FilterSelect";
import { Pill } from "@/components/ui";
import { getKpiLots, getKpiMonthly, getKpiNotes, getTenantOutlook, type KpiMonth, type TenantOutlook } from "@/lib/data";
import { explain, lotVariance, totals, volumeRate, type Totals, type Why } from "@/lib/bva";
import { monthLabel, monthShort, pct, rp, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import type { Action } from "@/lib/insights";

export const dynamic = "force-dynamic";

type Lang = "en" | "id";
type Metric = "rental" | "net" | "occ" | "sc";

const SRC: Record<string, [string, string]> = {
  b25: ["Budgeting SVO 2026–2030: 2025 actual to August, forecast September–December", "Budgeting SVO 2026–2030: aktual 2025 s.d. Agustus, forecast September–Desember"],
  b26: ["Budget 2026 (Budgeting SVO 2026–2030), discounts from the Leasing Income Report", "Budget 2026 (Budgeting SVO 2026–2030), diskon dari Leasing Income Report"],
  kpi: ["Monthly KPI report (occupancy database), discounts from the Leasing Income Report", "Laporan KPI bulanan (database okupansi), diskon dari Leasing Income Report"],
  b27e: ["Budget SVO 2027–2031: best estimate for December 2026", "Budget SVO 2027–2031: perkiraan terbaik Desember 2026"],
  b27: ["Budget 2027 (Budget SVO 2027–2031)", "Budget 2027 (Budget SVO 2027–2031)"],
};

const metricOf = (m: Metric) => (r: KpiMonth): number | null =>
  m === "rental" ? r.rental : m === "sc" ? r.sc : m === "occ" ? r.occupied / r.nla : r.disc_rental == null ? null : r.rental + r.disc_rental + (r.grace_rental ?? 0);

function BvaChart({ rows, metric, lang, labels }: { rows: KpiMonth[]; metric: Metric; lang: Lang; labels: { actual: string; budget: string; forecast: string } }) {
  const months = [...new Set(rows.map((r) => r.month))].sort();
  const f = metricOf(metric);
  const series = (sc: KpiMonth["scenario"]) => months.map((m) => { const r = rows.find((x) => x.month === m && x.scenario === sc); return r ? f(r) : null; });
  const act = series("actual"), bud = series("budget"), fc = series("forecast");
  const all = [...act, ...bud, ...fc].filter((v): v is number => v != null);
  const W = 960, H = 300, P = { l: 64, r: 12, t: 16, b: 34 };
  const lo = metric === "occ" ? Math.max(0, Math.floor(Math.min(...all) * 10) / 10 - 0.05) : 0;
  const hi = metric === "occ" ? 1.02 : Math.max(...all) * 1.08;
  const xs = (i: number) => P.l + (i + 0.5) * ((W - P.l - P.r) / months.length);
  const ys = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const fmt = (v: number) => (metric === "occ" ? pct(v, 0, lang) : rp(v, lang, 1).replace(/^Rp /, "").replace(" billion", " bn").replace(" miliar", " M").replace(" million", " m").replace(" juta", " jt"));
  const path = (vals: (number | null)[]) => { let d = "", pen = false; vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${xs(i).toFixed(1)},${ys(v).toFixed(1)}`; pen = true; }); return d; };
  // forecast continues from the last actual point before it
  const fcLine = fc.map((v, i) => (v == null && act[i] != null && fc[i + 1] != null ? act[i] : v));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => lo + k * (hi - lo));
  const years = [...new Set(months.map((m) => m.slice(0, 4)))];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="occ-chart" role="img">
      {ticks.map((v, i) => <g key={i}><line x1={P.l} x2={W - P.r} y1={ys(v)} y2={ys(v)} stroke="#e6ebe8" /><text x={P.l - 8} y={ys(v) + 4} textAnchor="end" fontSize="11" fill="#7a857f">{fmt(v)}</text></g>)}
      {years.map((y) => { const i = months.findIndex((m) => m.startsWith(y)); return <g key={y}>{i > 0 && <line x1={xs(i) - (xs(1) - xs(0)) / 2} x2={xs(i) - (xs(1) - xs(0)) / 2} y1={P.t} y2={H - P.b} stroke="#cfd8d3" strokeDasharray="2 3" />}<text x={xs(i) + 2} y={P.t + 10} fontSize="11" fontWeight="600" fill="#45514b">{y}</text></g>; })}
      <path d={path(bud)} fill="none" stroke="#8a96a8" strokeWidth="2" strokeDasharray="6 4" />
      <path d={path(fcLine)} fill="none" stroke="#d97706" strokeWidth="2" strokeDasharray="3 3" />
      <path d={path(act)} fill="none" stroke="#1f6b45" strokeWidth="2.4" />
      {months.map((m, i) => (
        <g key={m}>
          {i % 3 === 0 && <text x={xs(i)} y={H - 12} textAnchor="middle" fontSize="10.5" fill="#7a857f">{monthShort(m, lang)}</text>}
          {act[i] != null && <circle cx={xs(i)} cy={ys(act[i]!)} r="2.6" fill="#1f6b45" />}
          <rect x={xs(i) - 12} y={P.t} width="24" height={H - P.t - P.b} fill="transparent"><title>{[monthLabel(m, true, lang), act[i] != null ? `${labels.actual}: ${fmt(act[i]!)}` : "", fc[i] != null ? `${labels.forecast}: ${fmt(fc[i]!)}` : "", bud[i] != null ? `${labels.budget}: ${fmt(bud[i]!)}` : ""].filter(Boolean).join("\n")}</title></rect>
        </g>
      ))}
    </svg>
  );
}

export default async function Budget({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { lang, t, x } = await getLang();
  const L = (en: string, id: string) => (lang === "id" ? id : en);
  const [km, lots, notes, outlook] = await Promise.all([getKpiMonthly(), getKpiLots(2026), getKpiNotes(), getTenantOutlook()]);
  const actual26 = km.filter((r) => r.scenario === "actual" && r.month.startsWith("2026"));
  if (!actual26.length) {
    return <Shell><div className="page-head"><div><h1>{t.budget}</h1><p className="muted">{L("No budget or KPI figures loaded yet.", "Belum ada data budget atau KPI.")}</p></div></div></Shell>;
  }
  const latest = actual26.at(-1)!.month;
  const monthOpts = actual26.map((r) => ({ value: r.month.slice(0, 7), label: monthLabel(r.month, true, lang) })).reverse();
  const month = monthOpts.some((o) => o.value === sp.month) ? sp.month! + "-01" : latest;
  const ytd = sp.view === "ytd";
  const metric: Metric = (["rental", "net", "occ", "sc"] as const).includes(sp.chart as Metric) ? (sp.chart as Metric) : "rental";
  const inPeriod = (m: string) => (ytd ? m >= month.slice(0, 4) + "-01-01" && m <= month : m === month);
  const A = totals(km.filter((r) => r.scenario === "actual" && inPeriod(r.month)))!;
  const B = totals(km.filter((r) => r.scenario === "budget" && inPeriod(r.month)))!;
  const lyMonths = (m: string) => `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`;
  const LY = totals(km.filter((r) => r.scenario !== "budget" && r.month.startsWith(String(Number(month.slice(0, 4)) - 1)) && (ytd ? r.month <= lyMonths(month) : r.month === lyMonths(month))));
  const periodLabel = ytd ? `${monthLabel(month.slice(0, 4) + "-01-01", false, lang)}–${monthLabel(month, true, lang)}` : monthLabel(month, true, lang);
  const idx = ytd ? Array.from({ length: Number(month.slice(5, 7)) }, (_, i) => i) : [Number(month.slice(5, 7)) - 1];

  const loc = lang === "id" ? "id-ID" : "en-US";
  const sqm = (v: number | null) => (v == null ? "–" : v.toLocaleString(loc, { maximumFractionDigits: 0 }));
  const money = (v: number | null) => (v == null ? "–" : rp(v, lang, 2));
  const mio = (v: number) => (v / 1e6).toLocaleString(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nice = (s: string) => (s === s.toUpperCase() ? titleCase(s) : s);
  const perSqm = (v: number | null) => (v == null ? "–" : `Rp ${v.toLocaleString(loc, { maximumFractionDigits: 0 })}`);
  const sign = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "");
  const signed = (v: number, f: (n: number) => string) => `${sign(v)}${f(Math.abs(v))}`;

  type Row = { label: string; a: number | null; b: number | null; ly?: number | null; f: (v: number | null) => string; kind?: "sub" | "total" | "head"; pts?: boolean; target?: string };
  const net = (T: Totals | null) => (T && T.netRental != null && T.netSc != null ? T.netRental + T.netSc : null);
  const rows: Row[] = [
    { label: L("Space", "Area"), a: null, b: null, f: () => "", kind: "head" },
    { label: L("Net leasable area (m²)", "Net leasable area (m²)"), a: A.nla, b: B.nla, ly: LY?.nla, f: sqm },
    { label: L("Occupied area (m²)", "Area terisi (m²)"), a: A.occupied, b: B.occupied, ly: LY?.occupied, f: sqm },
    { label: L("Occupancy rate", "Tingkat okupansi"), a: A.occupancy, b: B.occupancy, ly: LY?.occupancy, f: (v) => pct(v, 1, lang), pts: true, target: A.targetOcc != null ? `${L("KPI target", "Target KPI")} ${pct(A.targetOcc, 0, lang)}` : undefined },
    { label: L("Customer experience area (m²)", "Area customer experience (m²)"), a: A.exp, b: B.exp, ly: LY?.exp, f: sqm },
    { label: L("Rental", "Sewa"), a: null, b: null, f: () => "", kind: "head" },
    { label: L("Gross rental", "Sewa bruto"), a: A.rental, b: B.rental, ly: LY?.rental, f: money },
    { label: L("Discounts", "Diskon"), a: A.discRental, b: B.discRental, ly: LY?.discRental, f: money, kind: "sub" },
    { label: L("Grace period", "Grace period"), a: A.graceRental, b: B.graceRental, ly: LY?.graceRental, f: money, kind: "sub" },
    { label: L("Net rental", "Sewa bersih"), a: A.netRental, b: B.netRental, ly: LY?.netRental, f: money, kind: "total" },
    { label: L("Average rental (per m² let per month)", "Rata-rata sewa (per m² tersewa per bulan)"), a: A.avgRental, b: B.avgRental, ly: LY?.avgRental, f: perSqm, target: A.targetAvg != null ? `${L("KPI target", "Target KPI")} ${perSqm(A.targetAvg)}` : undefined },
    { label: L("Service charge", "Service charge"), a: null, b: null, f: () => "", kind: "head" },
    { label: L("Service charge", "Service charge"), a: A.sc, b: B.sc, ly: LY?.sc, f: money },
    { label: L("Discounts", "Diskon"), a: A.discSc, b: B.discSc, ly: LY?.discSc, f: money, kind: "sub" },
    { label: L("Grace period", "Grace period"), a: A.graceSc, b: B.graceSc, ly: LY?.graceSc, f: money, kind: "sub" },
    { label: L("Net service charge", "Service charge bersih"), a: A.netSc, b: B.netSc, ly: LY?.netSc, f: money, kind: "total" },
    { label: L("Average service charge (per m² let per month)", "Rata-rata service charge (per m² tersewa per bulan)"), a: A.avgSc, b: B.avgSc, ly: LY?.avgSc, f: perSqm },
    { label: L("Total", "Total"), a: null, b: null, f: () => "", kind: "head" },
    { label: L("Net rental + service charge", "Sewa + service charge bersih"), a: net(A), b: net(B), ly: net(LY), f: money, kind: "total" },
  ];

  // reasons, from the leasing income report's lot lines
  const totalVar = (net(A) ?? 0) - (net(B) ?? 0);
  const whys = explain(lots, idx, totalVar);
  const whyTitle: Record<Why["key"], string> = {
    pipeline: L("Budgeted to open, not trading yet", "Dibudgetkan buka, belum beroperasi"),
    ended: L("Left earlier than the budget assumed", "Keluar lebih awal dari asumsi budget"),
    rsUnder: L("Revenue sharing tenants below budget", "Tenant revenue sharing di bawah budget"),
    rsOver: L("Revenue sharing tenants above budget", "Tenant revenue sharing di atas budget"),
    fixed: L("Fixed rent differences", "Selisih sewa tetap"),
    discMore: L("More discounts and relief than budgeted", "Diskon dan keringanan lebih besar dari budget"),
    discLess: L("Less discount than budgeted", "Diskon lebih kecil dari budget"),
    grace: L("Grace periods", "Grace period"),
    other: L("Not split by lot (KPI report vs leasing income report)", "Tidak terurai per unit (laporan KPI vs leasing income report)"),
  };
  const maxWhy = Math.max(1, ...whys.map((w) => Math.abs(w.amount)));
  const itemText = (w: Why) => w.items.slice(0, 8).map((i) => `${nice(i.name)}${w.key === "pipeline" || w.key === "ended" ? ` (${i.lot})` : ""} ${signed(i.amount, (n) => rp(n, lang))}`).join(", ") + (w.items.length > 8 ? L(` and ${w.items.length - 8} more`, ` dan ${w.items.length - 8} lainnya`) : "");
  const vr = volumeRate(A, B);

  // lot table
  const monthNotes = notes.filter((n) => n.month === month || (ytd && n.month === notes.filter((k) => k.month <= month).map((k) => k.month).sort().at(-1)));
  const storeNote = (s: string) => monthNotes.filter((n) => n.store && n.store.toUpperCase() === s.toUpperCase() && !n.metric.startsWith("summary")).map((n) => n.note.trim()).filter((v, i, a) => a.findIndex((w) => w.toLowerCase() === v.toLowerCase()) === i).join("; ");
  const lotRows = lotVariance(lots, idx).filter((r) => Math.abs(r.amount) >= 1_000_000).sort((a, b) => a.amount - b.amount);
  const summaryNotes = monthNotes.filter((n) => n.metric.startsWith("summary:") || n.metric === "renewal_progress");
  const noteLabel: Record<string, string> = {
    "summary:occupied": L("Occupied area", "Area terisi"), "summary:occupancy": L("Occupancy", "Okupansi"), "summary:rental": L("Rental", "Sewa"), "summary:net_rental": L("Net rental", "Sewa bersih"),
    "summary:sc": L("Service charge", "Service charge"), "summary:net_sc": L("Net service charge", "Service charge bersih"), "summary:avg_rental": L("Average rental", "Rata-rata sewa"), "summary:avg_sc": L("Average service charge", "Rata-rata service charge"), renewal_progress: L("Renewal progress", "Progres renewal"),
  };
  const shownNotes = summaryNotes.filter((n, i) => summaryNotes.findIndex((k) => k.note === n.note) === i);

  // years: 2025, 2026 budget, 2026 actual + forecast, 2027 budget
  const yr = (y: string, sc: KpiMonth["scenario"][]) => totals(km.filter((r) => r.month.startsWith(y) && sc.includes(r.scenario)));
  const Y25 = yr("2025", ["actual", "forecast"]), B26 = yr("2026", ["budget"]), A26 = yr("2026", ["actual", "forecast"]), B27 = yr("2027", ["budget"]);
  const dec = (y: string, sc: KpiMonth["scenario"][]) => km.find((r) => r.month === `${y}-12-01` && sc.includes(r.scenario));
  const yearCols = [
    { h: L("2025 actual + forecast", "2025 aktual + forecast"), T: Y25, d: dec("2025", ["actual", "forecast"]) },
    { h: L("2026 budget", "Budget 2026"), T: B26, d: dec("2026", ["budget"]) },
    { h: L(`2026 actual to ${monthShort(latest, lang)} + forecast`, `2026 aktual s.d. ${monthShort(latest, lang)} + forecast`), T: A26, d: dec("2026", ["actual", "forecast"]) },
    { h: L("2027 budget", "Budget 2027"), T: B27, d: dec("2027", ["budget"]) },
  ];
  const yearRows: { label: string; f: (T: Totals | null, d?: KpiMonth) => number | null; fmt: (v: number | null) => string; pts?: boolean }[] = [
    { label: L("Gross rental", "Sewa bruto"), f: (T) => T?.rental ?? null, fmt: money },
    { label: L("Net rental", "Sewa bersih"), f: (T) => T?.netRental ?? null, fmt: money },
    { label: L("Service charge", "Service charge"), f: (T) => T?.sc ?? null, fmt: money },
    { label: L("Net service charge", "Service charge bersih"), f: (T) => T?.netSc ?? null, fmt: money },
    { label: L("Average occupancy", "Rata-rata okupansi"), f: (T) => T?.occupancy ?? null, fmt: (v) => pct(v, 1, lang), pts: true },
    { label: L("Occupancy in December", "Okupansi Desember"), f: (_, d) => (d ? d.occupied / d.nla : null), fmt: (v) => pct(v, 1, lang), pts: true },
    { label: L("Average rental (per m² per month)", "Rata-rata sewa (per m² per bulan)"), f: (T) => T?.avgRental ?? null, fmt: perSqm },
    { label: L("Average service charge (per m² per month)", "Rata-rata service charge (per m² per bulan)"), f: (T) => T?.avgSc ?? null, fmt: perSqm },
  ];
  const b27Open = km.filter((r) => r.month.startsWith("2027") && r.scenario === "budget");
  const b27Jump = b27Open.find((r, i) => i > 0 && r.occupied - b27Open[i - 1].occupied > 1000);

  // headline cards
  const varPct = (a: number | null, b: number | null) => (a == null || !b ? null : a / b - 1);
  const card = (title: string, a: string, b: string, v: number | null, featured = false, pts = false) => (
    <div className={"card stat" + (featured ? " featured" : "")}>
      <div className="stat-head"><span>{title}</span></div>
      <div className="stat-value">{a}</div>
      <div className={"delta" + (featured ? "" : " muted")}>{L("Budget", "Budget")} {b}{v != null ? <> · <b className={featured ? "" : v < 0 ? "down" : "up"}>{pts ? `${sign(v)}${(Math.abs(v) * 100).toLocaleString(loc, { maximumFractionDigits: 1 })} ${L("pts", "poin")}` : `${sign(v)}${pct(Math.abs(v), 1, lang)}`}</b></> : null}</div>
    </div>
  );

  // actions
  const actions: Action[] = [];
  const pipe = whys.find((w) => w.key === "pipeline");
  if (pipe) actions.push({ page: "budget", href: "/budget#why", title: L("Push the budgeted openings that haven't started", "Dorong pembukaan yang sudah dibudgetkan tapi belum mulai"), detail: L(`${pipe.items.map((i) => `${nice(i.name)} (${i.lot})`).join(", ")} cost ${rp(Math.abs(pipe.amount), lang)} against budget in ${periodLabel}.`, `${pipe.items.map((i) => `${nice(i.name)} (${i.lot})`).join(", ")} menyebabkan selisih ${rp(Math.abs(pipe.amount), lang)} dari budget pada ${periodLabel}.`) });
  const under = whys.find((w) => w.key === "rsUnder");
  if (under) actions.push({ page: "budget", href: "/rankings", title: L("Review the revenue sharing tenants furthest below budget", "Tinjau tenant revenue sharing yang paling jauh di bawah budget"), detail: L(`${under.items.slice(0, 5).map((i) => `${titleCase(i.name)} ${signed(i.amount, (n) => rp(n, lang))}`).join(", ")}. Compare them with their peers on the Rankings page before the 2027 reforecast.`, `${under.items.slice(0, 5).map((i) => `${titleCase(i.name)} ${signed(i.amount, (n) => rp(n, lang))}`).join(", ")}. Bandingkan dengan grupnya di halaman Peringkat sebelum reforecast 2027.`) });
  const disc = whys.find((w) => w.key === "discMore");
  if (disc) actions.push({ page: "budget", href: "/relief", title: L("Check discounts and relief that weren't in the budget", "Cek diskon dan keringanan yang tidak ada di budget"), detail: L(`${rp(Math.abs(disc.amount), lang)} more than budgeted in ${periodLabel}, mostly ${disc.items.slice(0, 4).map((i) => titleCase(i.name)).join(", ")}.`, `${rp(Math.abs(disc.amount), lang)} lebih besar dari budget pada ${periodLabel}, terutama ${disc.items.slice(0, 4).map((i) => titleCase(i.name)).join(", ")}.`) });

  const viewHref = (v: "month" | "ytd") => `?${new URLSearchParams({ ...(sp.month ? { month: sp.month } : {}), ...(v === "ytd" ? { view: "ytd" } : {}), ...(sp.chart ? { chart: sp.chart } : {}) })}`;
  const chartHref = (c: Metric) => `?${new URLSearchParams({ ...(sp.month ? { month: sp.month } : {}), ...(ytd ? { view: "ytd" } : {}), chart: c })}#chart`;
  // tenant plan behind Budget 2027 vs what has happened since
  type PlanTab = "moves" | "openings" | "discounts";
  const planTab: PlanTab = sp.plan === "openings" || sp.plan === "discounts" ? sp.plan : "moves";
  const planHref = (p: PlanTab) => `?${new URLSearchParams({ ...(sp.month ? { month: sp.month } : {}), ...(ytd ? { view: "ytd" } : {}), ...(sp.chart ? { chart: sp.chart } : {}), ...(p !== "moves" ? { plan: p } : {}) })}#plan`;
  const planRows = outlook.filter((o) => o.section === planTab);
  const assumptions = outlook.filter((o) => o.section === "assumptions");
  const tabLabel: Record<PlanTab, string> = { moves: L("Tenant moves", "Pergerakan tenant"), openings: L("New tenants", "Tenant baru"), discounts: L("2027 discounts", "Diskon 2027") };
  const verdictPill = (v: TenantOutlook["verdict"]) =>
    v === "holds" ? <Pill tone="green">{L("Plan holds", "Sesuai rencana")}</Pill>
    : v === "earlier" ? <Pill tone="green">{L("Earlier than budget", "Lebih cepat dari budget")}</Pill>
    : v === "later" ? <Pill tone="orange">{L("Later than budget", "Lebih lambat dari budget")}</Pill>
    : v === "changed" ? <Pill tone="red">{L("Differs from budget", "Berbeda dari budget")}</Pill>
    : v === "open" ? <Pill tone="grey">{L("Not confirmed yet", "Belum dikonfirmasi")}</Pill> : null;
  const tx = (o: TenantOutlook, f: "plan" | "status") => (lang === "id" ? o[`${f}_id` as const] : o[`${f}_en` as const]) ?? "";
  const planCount = (sec: PlanTab, v?: TenantOutlook["verdict"]) => outlook.filter((o) => o.section === sec && (!v || o.verdict === v)).length;
  const assumptionTitle: Record<string, string> = { "Sales growth": "Pertumbuhan omzet", "Tenants with flat sales": "Tenant dengan omzet datar", "First-year sales for new tenants": "Omzet tahun pertama tenant baru", "Meetings behind the numbers": "Meeting di balik angka" };
  const varCell = (r: Row) => {
    if (r.a == null || r.b == null) return <><td className="r muted">–</td><td className="r muted">–</td></>;
    const d = r.a - r.b;
    const cls = Math.abs(d) < 1e-9 ? "" : d > 0 ? "pos" : "neg";
    return <><td className={"r " + cls}>{r.pts ? `${sign(d)}${(Math.abs(d) * 100).toLocaleString(loc, { maximumFractionDigits: 1 })} ${L("pts", "poin")}` : `${sign(d)}${r.f(Math.abs(d)).replace(/^-/, "")}`}</td><td className={"r " + cls}>{r.pts || !r.b || r.kind === "sub" ? "" : `${sign(d)}${pct(Math.abs(d / r.b), 1, lang)}`}</td></>;
  };

  return (
    <Shell>
      <div className="page-head">
        <div>
          <h1>{t.budget}</h1>
          <p className="muted">{L("The monthly report: KPI figures against Budget 2026, why they differ, and the Budget 2027 outlook.", "Laporan bulanan: angka KPI dibanding Budget 2026, penyebab selisihnya, dan proyeksi Budget 2027.")}</p>
        </div>
      </div>
      <div className="filters">
        <FilterSelect name="month" label={L("Month", "Bulan")} value={month.slice(0, 7)} options={monthOpts} />
        <div className="filter"><span className="muted tiny">{L("Show", "Tampilkan")}</span><div className="seg"><a href={viewHref("month")} className={ytd ? "" : "on"}>{L("This month", "Bulan ini")}</a><a href={viewHref("ytd")} className={ytd ? "on" : ""}>{L("Year to date", "Sejak awal tahun")}</a></div></div>
      </div>

      <div className="summary">
        {card(L(`Occupancy, ${periodLabel}`, `Okupansi, ${periodLabel}`), pct(A.occupancy, 1, lang), pct(B.occupancy, 1, lang), A.occupancy - B.occupancy, true, true)}
        {card(L("Net rental", "Sewa bersih"), money(A.netRental), money(B.netRental), varPct(A.netRental, B.netRental))}
        {card(L("Net service charge", "Service charge bersih"), money(A.netSc), money(B.netSc), varPct(A.netSc, B.netSc))}
        {card(L("Average rental", "Rata-rata sewa"), perSqm(A.avgRental), perSqm(B.avgRental), varPct(A.avgRental, B.avgRental))}
      </div>

      <div className="grid">
        <div className="card span-4">
          <div className="card-head"><div><h3>{L("KPI comparison", "Perbandingan KPI")}</h3><div className="muted tiny">{ytd ? L("Year to date: money is summed, areas are monthly averages.", "Sejak awal tahun: nilai uang dijumlah, luas adalah rata-rata bulanan.") : L("One month.", "Satu bulan.")}</div></div><span className="muted small">{periodLabel}</span></div>
          <div className="table-wrap">
            <table className="table compact bva">
              <thead><tr><th></th><th className="r">{L("Actual", "Aktual")}</th><th className="r">{L("Budget", "Budget")}</th><th className="r">{L("Variance", "Selisih")}</th><th className="r">%</th><th className="r">{L("Same period 2025", "Periode sama 2025")}</th><th></th></tr></thead>
              <tbody>
                {rows.map((r, i) => r.kind === "head"
                  ? <tr key={i} className="head"><td colSpan={7}>{r.label}</td></tr>
                  : (
                    <tr key={i} className={r.kind ?? ""}>
                      <td>{r.label}</td>
                      <td className="r"><b>{r.f(r.a)}</b></td>
                      <td className="r">{r.f(r.b)}</td>
                      {varCell(r)}
                      <td className="r muted">{r.ly == null ? "–" : r.f(r.ly)}</td>
                      <td className="muted tiny">{r.target ?? ""}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="muted tiny">{L("Net = gross less discounts and grace periods. Averages divide by occupied area. 2025 has no discount split in the budget file, so its net lines are blank.", "Bersih = bruto dikurangi diskon dan grace period. Rata-rata dibagi luas terisi. Data 2025 di file budget tidak memisahkan diskon, jadi baris bersihnya kosong.")}</p>
        </div>

        <div className="card span-2" id="why">
          <div className="card-head"><div><h3>{L("Why actual differs from budget", "Penyebab selisih aktual dan budget")}</h3><div className="muted tiny">{L(`Net rental + service charge, ${periodLabel}: `, `Sewa + service charge bersih, ${periodLabel}: `)}<b className={totalVar < 0 ? "down" : "up"}>{signed(totalVar, (n) => rp(n, lang))}</b></div></div></div>
          <ul className="why">
            {whys.map((w) => (
              <li key={w.key}>
                <div className="grow">
                  <div className="list-title">{whyTitle[w.key]}</div>
                  <div className="rbar"><span style={{ width: `${Math.max(2, (Math.abs(w.amount) / maxWhy) * 100)}%` }} className={w.amount >= 0 ? "above" : "below"} /></div>
                  {w.items.length ? <div className="muted tiny" style={{ marginTop: 4 }}>{itemText(w)}</div> : null}
                </div>
                <div className={"amt " + (w.amount < 0 ? "down" : "up")}>{signed(w.amount, (n) => rp(n, lang))}</div>
              </li>
            ))}
          </ul>
          <p className="muted tiny">{L(`Gross rental is ${signed(A.rental - B.rental, (n) => rp(n, lang))} against budget: ${signed(vr.volume, (n) => rp(n, lang))} because less space is let (${sqm(Math.abs(A.occupied - B.occupied))} m² ${A.occupied < B.occupied ? "fewer" : "more"} on average, at the budget's ${perSqm(B.avgRental)} per m²) and ${signed(vr.rate, (n) => rp(n, lang))} because the space that trades earns ${A.avgRental < B.avgRental ? "less" : "more"} per m² than budgeted.`, `Sewa bruto ${signed(A.rental - B.rental, (n) => rp(n, lang))} dari budget: ${signed(vr.volume, (n) => rp(n, lang))} karena area tersewa lebih ${A.occupied < B.occupied ? "kecil" : "besar"} (rata-rata ${sqm(Math.abs(A.occupied - B.occupied))} m², dengan tarif budget ${perSqm(B.avgRental)} per m²) dan ${signed(vr.rate, (n) => rp(n, lang))} karena area yang beroperasi menghasilkan sewa per m² ${A.avgRental < B.avgRental ? "lebih rendah" : "lebih tinggi"} dari budget.`)}</p>
        </div>

        <div className="card span-2">
          <div className="card-head"><div><h3>{L("Analyst notes in the monthly KPI report", "Catatan analis di laporan KPI bulanan")}</h3><div className="muted tiny">{shownNotes.length ? L(`${monthLabel(shownNotes[0].month, true, lang)}, as written in the report (Indonesian)`, `${monthLabel(shownNotes[0].month, true, lang)}, sesuai laporan`) : ""}</div></div></div>
          {shownNotes.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {shownNotes.map((n) => <div key={n.id}><div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>{noteLabel[n.metric] ?? titleCase(n.metric.replace("summary:", ""))}</div><p className="note-block">{n.note}</p></div>)}
            </div>
          ) : <p className="muted small">{L("No notes for this month yet. Notes are loaded from the November 2026 report.", "Belum ada catatan untuk bulan ini. Catatan dimuat dari laporan November 2026.")}</p>}
        </div>

        <div className="card span-4" id="chart">
          <div className="card-head">
            <div><h3>{L("2025 to 2027: actual, forecast and budget", "2025 sampai 2027: aktual, forecast dan budget")}</h3><div className="legend"><span><i style={{ background: "#1f6b45" }} />{L("Actual", "Aktual")}</span><span><i style={{ background: "#d97706" }} />{L("Forecast / best estimate", "Forecast / perkiraan terbaik")}</span><span><i style={{ background: "#8a96a8" }} />{L("Budget", "Budget")}</span></div></div>
            <div className="seg">{(["rental", "net", "sc", "occ"] as Metric[]).map((m) => <a key={m} href={chartHref(m)} className={metric === m ? "on" : ""}>{{ rental: L("Gross rental", "Sewa bruto"), net: L("Net rental", "Sewa bersih"), sc: L("Service charge", "Service charge"), occ: L("Occupancy", "Okupansi") }[m]}</a>)}</div>
          </div>
          <BvaChart rows={km} metric={metric} lang={lang} labels={{ actual: L("Actual", "Aktual"), budget: L("Budget", "Budget"), forecast: L("Forecast", "Forecast") }} />
        </div>

        <div className="card span-4" id="y2027">
          <div className="card-head"><div><h3>{L("Year view and the 2027 budget", "Ringkasan tahunan dan Budget 2027")}</h3><div className="muted tiny">{L("Full-year totals. 2026 combines actual months with the December best estimate from the 2027 budget file.", "Total setahun. 2026 menggabungkan bulan aktual dengan perkiraan terbaik Desember dari file budget 2027.")}</div></div></div>
          <div className="table-wrap">
            <table className="table compact bva">
              <thead><tr><th></th>{yearCols.map((c) => <th key={c.h} className="r">{c.h}</th>)}<th className="r">{L("2027 vs 2026", "2027 vs 2026")}</th></tr></thead>
              <tbody>
                {yearRows.map((r) => {
                  const a = r.f(A26, yearCols[2].d), b = r.f(B27, yearCols[3].d);
                  const d = a == null || b == null ? null : r.pts ? b - a : a ? b / a - 1 : null;
                  return (
                    <tr key={r.label}>
                      <td>{r.label}</td>
                      {yearCols.map((c) => <td key={c.h} className="r">{r.fmt(r.f(c.T, c.d))}</td>)}
                      <td className={"r " + (d == null ? "muted" : d < 0 ? "neg" : "pos")}>{d == null ? "–" : r.pts ? `${sign(d)}${(Math.abs(d) * 100).toLocaleString(loc, { maximumFractionDigits: 1 })} ${L("pts", "poin")}` : `${sign(d)}${pct(Math.abs(d), 1, lang)}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted tiny">
            {B27 && A26 ? L(`Budget 2027 plans ${rp(B27.netRental ?? 0, lang)} net rental, ${signed((B27.netRental ?? 0) - (A26.netRental ?? 0), (n) => rp(n, lang))} on 2026 and ${signed((B27.netRental ?? 0) - (B26?.netRental ?? 0), (n) => rp(n, lang))} on Budget 2026.`, `Budget 2027 merencanakan sewa bersih ${rp(B27.netRental ?? 0, lang)}, ${signed((B27.netRental ?? 0) - (A26.netRental ?? 0), (n) => rp(n, lang))} dari 2026 dan ${signed((B27.netRental ?? 0) - (B26?.netRental ?? 0), (n) => rp(n, lang))} dari Budget 2026.`) : ""}
            {b27Jump ? L(` Occupancy is budgeted to step up in ${monthLabel(b27Jump.month, true, lang)} (to ${pct(b27Jump.occupied / b27Jump.nla, 1, lang)}), when new space is planned to open.`, ` Okupansi dibudgetkan naik di ${monthLabel(b27Jump.month, true, lang)} (menjadi ${pct(b27Jump.occupied / b27Jump.nla, 1, lang)}), saat area baru direncanakan buka.`) : ""}
            {L(" Years 2028 to 2031 of the 2027–2031 budget file aren't loaded yet.", " Tahun 2028 sampai 2031 dari file budget 2027–2031 belum dimuat.")}
          </p>
        </div>

        {outlook.length ? (
          <div className="card span-4" id="plan">
            <div className="card-head">
              <div><h3>{L("Tenant plan behind Budget 2027, and what has happened since", "Rencana tenant di balik Budget 2027, dan perkembangannya")}</h3><div className="muted tiny">{L("Plan from the notes tab of the Budget 2027–2031 file (4 Nov 2026). Status from the leasing letters to 21 Dec 2026 and updates from the leasing team.", "Rencana dari tab notes file Budget 2027–2031 (4 Nov 2026). Status dari surat leasing s/d 21 Des 2026 dan update tim leasing.")}</div></div>
              <div className="seg">{(["moves", "openings", "discounts"] as PlanTab[]).map((p) => <a key={p} href={planHref(p)} className={planTab === p ? "on" : ""}>{tabLabel[p]} <span className="chip-n">{planCount(p)}</span></a>)}</div>
            </div>
            <p className="muted small plan-sum">
              {L(`${planCount(planTab, "holds") + planCount(planTab, "earlier")} on plan or ahead, ${planCount(planTab, "later")} later than budget, ${planCount(planTab, "changed")} different from budget, ${planCount(planTab, "open")} with no document yet.`, `${planCount(planTab, "holds") + planCount(planTab, "earlier")} sesuai atau lebih cepat, ${planCount(planTab, "later")} lebih lambat, ${planCount(planTab, "changed")} berbeda dari budget, ${planCount(planTab, "open")} belum ada dokumen.`)}
            </p>
            <div className="table-wrap">
              <table className="table compact plan">
                <thead><tr><th>{L("Tenant", "Tenant")}</th><th>{L("Budget 2027 assumed", "Asumsi Budget 2027")}</th><th>{L("Latest status", "Status terbaru")}</th><th></th></tr></thead>
                <tbody>
                  {planRows.map((o) => (
                    <tr key={o.id}>
                      <td><b>{nice(o.store)}</b>{o.unit ? <div className="muted tiny">{o.unit}{o.sqm ? ` · ${o.sqm.toLocaleString(loc, { maximumFractionDigits: 0 })} m²` : ""}</div> : null}</td>
                      <td className="muted">{tx(o, "plan")}</td>
                      <td>{tx(o, "status")}{o.source ? <div className="muted tiny">{o.source}</div> : null}</td>
                      <td>{verdictPill(o.verdict)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {assumptions.length ? (
          <div className="card span-4" id="assumptions">
            <div className="card-head"><div><h3>{L("What Budget 2027 assumes", "Asumsi Budget 2027")}</h3><div className="muted tiny">{L("From the notes tab of the budget file. The file has no written meeting minutes.", "Dari tab notes file budget. File ini tidak berisi notulen meeting tertulis.")}</div></div></div>
            <ul className="insights">
              {assumptions.map((o) => <li key={o.id}><b>{lang === "id" ? assumptionTitle[o.store] ?? o.store : o.store}.</b> {tx(o, "plan")}</li>)}
            </ul>
          </div>
        ) : null}

        <div className="card span-4" id="lots">
          <div className="card-head"><div><h3>{L("Variance by lot", "Selisih per unit")}</h3><div className="muted tiny">{L("Rp million. Leasing income report lines with a difference of Rp 1 million or more, biggest shortfall first. RS = revenue sharing.", "Rp juta. Baris leasing income report dengan selisih Rp 1 juta atau lebih, kekurangan terbesar di atas. RS = revenue sharing.")}</div></div><span className="muted small">{periodLabel}</span></div>
          <div className="table-wrap">
            <table className="table compact bva">
              <thead><tr><th>{L("Store", "Toko")}</th><th></th><th className="r">{L("Rent budget", "Sewa budget")}</th><th className="r">{L("Rent actual", "Sewa aktual")}</th><th className="r">{L("SC budget", "SC budget")}</th><th className="r">{L("SC actual", "SC aktual")}</th><th className="r">{L("Discount var.", "Selisih diskon")}</th><th className="r">{L("Total var.", "Total selisih")}</th></tr></thead>
              <tbody>
                {lotRows.map((r, i) => {
                  const note = storeNote(r.name);
                  return (
                    <tr key={i}>
                      <td style={{ whiteSpace: "normal" }}><b>{nice(r.name)}</b> <span className="muted tiny">{r.lot}</span>{note ? <div className="muted tiny">{L("Report: ", "Laporan: ")}{note}</div> : null}</td>
                      <td><Pill tone={r.kind === "pipeline" ? "blue" : r.left ? "grey" : r.kind === "rs" ? "green" : "orange"}>{r.kind === "pipeline" ? L("Not open yet", "Belum buka") : r.left ? L("Left", "Keluar") : r.kind === "rs" ? "RS" : L("Fixed", "Tetap")}</Pill></td>
                      <td className="r">{mio(r.bRent)}</td>
                      <td className="r">{mio(r.aRent)}</td>
                      <td className="r">{mio(r.bSc)}</td>
                      <td className="r">{mio(r.aSc)}</td>
                      <td className={"r " + (r.disc < 0 ? "neg" : r.disc > 0 ? "pos" : "muted")}>{r.disc ? `${sign(r.disc)}${mio(Math.abs(r.disc))}` : "–"}</td>
                      <td className={"r " + (r.amount < 0 ? "neg" : "pos")}><b>{sign(r.amount)}{mio(Math.abs(r.amount))}</b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <Actions title={x.recActions} sub={L("From the budget comparison", "Dari perbandingan budget")} items={actions} />

        <div className="card span-4">
          <div className="card-head"><h3>{L("Sources", "Sumber")}</h3></div>
          <ul className="insights">
            {[...new Set(km.map((r) => r.src).filter(Boolean) as string[])].map((s) => <li key={s}>{SRC[s] ? SRC[s][lang === "id" ? 1 : 0] : s}</li>)}
            <li>{L("Lot lines and the reasons above: Leasing Income Report 2026 (budget and actual per tenant).", "Baris per unit dan penyebab di atas: Leasing Income Report 2026 (budget dan aktual per tenant).")}</li>
            {outlook.length ? <li>{L("Tenant plan: notes, Diskon Rental and Diskon SC tabs of Budget SVO 2027–2031 (4 Nov 2026), set against the leasing letters and updates from the leasing team.", "Rencana tenant: tab notes, Diskon Rental dan Diskon SC di Budget SVO 2027–2031 (4 Nov 2026), dibandingkan dengan surat leasing dan update tim leasing.")}</li> : null}
          </ul>
        </div>
      </div>
    </Shell>
  );
}
