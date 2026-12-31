import Shell from "@/components/Shell";
import Actions from "@/components/Actions";
import TrendChart from "@/components/TrendChart";
import MallLayout, { type LotView } from "@/components/MallLayout";
import { getLeaseTerms, getMonthlyKpis, getSnapshotUnits, getSpecialTerms, getTenantMonths, getTenants, getUnitHistory, getUnits, type Stay, getTenantOutlook, outlookFor } from "@/lib/data";
import { getSnapshots } from "@/lib/changes";
import { dateLabel, monthLabel, monthShort, pct, rp, shiftMonth, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import { buildActions } from "@/lib/insights";
import { buildReminders } from "@/lib/reminders";
import { addDays, jakartaToday, leasingKpis, occupancyHistory, zoneOf } from "@/lib/leasing";
import { COMING_SOON, flyerOf, flyerStatus, slotIds } from "@/lib/floorplan";
import { Pill } from "@/components/ui";
import { monthsBetween, rankInGroups, rentBurden, tenantPerf } from "@/lib/perf";

export const dynamic = "force-dynamic";

/** two unit labels share a lot ("I - 101, 102, 103" and "I - 101") */
const overlaps = (a: string, b: string) => { const A = new Set(slotIds(a)); return slotIds(b).some((x) => A.has(x)); };

function OccChart({ rows, lang }: { rows: { month: string; occ: number }[]; lang: "en" | "id" }) {
  const W = 560, H = 300, P = { l: 44, r: 10, t: 14, b: 30 };
  const min = Math.max(0, Math.floor(Math.min(...rows.map((r) => r.occ)) * 10) / 10 - 0.05);
  const xs = (i: number) => P.l + (i / Math.max(1, rows.length - 1)) * (W - P.l - P.r);
  const ys = (v: number) => P.t + (1 - (v - min) / (1 - min)) * (H - P.t - P.b);
  const path = rows.map((r, i) => `${i ? "L" : "M"}${xs(i).toFixed(1)},${ys(r.occ).toFixed(1)}`).join("");
  const ticks = [min, (min + 1) / 2, 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="occ-chart" role="img">
      {ticks.map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={ys(v)} y2={ys(v)} stroke="#e6ebe8" /><text x={P.l - 6} y={ys(v) + 4} textAnchor="end" fontSize="11" fill="#7a857f">{pct(v, 0, lang)}</text></g>)}
      <path d={`${path}L${xs(rows.length - 1)},${H - P.b}L${xs(0)},${H - P.b}Z`} fill="#1f6b45" opacity="0.08" />
      <path d={path} fill="none" stroke="#1f6b45" strokeWidth="2.2" />
      {rows.map((r, i) => (i % 6 === 0) && <text key={r.month} x={xs(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#7a857f">{monthShort(r.month, lang)} {r.month.slice(2, 4)}</text>)}
      {rows.map((r, i) => <circle key={"c" + i} cx={xs(i)} cy={ys(r.occ)} r="9" fill="transparent"><title>{`${monthLabel(r.month, true, lang)}: ${pct(r.occ, 1, lang)}`}</title></circle>)}
      <circle cx={xs(rows.length - 1)} cy={ys(rows.at(-1)!.occ)} r="4" fill="#1f6b45" />
    </svg>
  );
}

export default async function Trends() {
  const { lang, t, x } = await getLang();
  const today = jakartaToday();
  const [kpisAll, tenants, terms, special, units, stays, snaps] = await Promise.all([getMonthlyKpis(), getTenants(), getLeaseTerms(), getSpecialTerms(), getUnits(), getUnitHistory(), getSnapshots().catch(() => [])]);
  const k = leasingKpis(units);
  // stores whose lease ended on paper only, for a scheme change (Puma): they are not closings
  const schemeChanges = (await getTenantOutlook()).filter((o) => o.kind === "scheme_change");
  const reserved = schemeChanges.flatMap((o) => (o.unit ? [o.unit] : []));
  const staying = (store: string) => !!outlookFor(schemeChanges, store);
  const isReserved = (unit: string) => reserved.some((r) => overlaps(r, unit));
  const kpis = kpisAll.filter((r) => r.sales > 0);
  const latest = kpis.at(-1)!.month;
  const sqm = (v: number) => v.toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 0 });
  const L = (en: string, id: string) => (lang === "id" ? id : en);

  // movers vs last year (revenue sharing tenants)
  const yearStart = latest.slice(0, 4) + "-01-01";
  const tm = await getTenantMonths(shiftMonth(yearStart, -12), latest);
  const ly = new Map(tm.filter((r) => r.month === shiftMonth(latest, -12)).map((r) => [r.tenant_id, r.sales ?? 0]));
  const movers = tm.filter((r) => r.month === latest && (r.sales ?? 0) > 0 && (ly.get(r.tenant_id) ?? 0) > 0).map((r) => ({ ...r, yoy: (r.sales ?? 0) / ly.get(r.tenant_id)! - 1 })).sort((a, b) => a.yoy - b.yoy);

  // occupancy history from the stays on each lot, ending with today's figure
  const occ = occupancyHistory(stays, k.nla, "2023-10-01", today);
  if (occ.length) occ[occ.length - 1] = { ...occ.at(-1)!, occ: k.occupancy };
  const occYearAgo = occ.find((r) => r.month === shiftMonth(today.slice(0, 7) + "-01", -12))?.occ;

  // first and last stay per store
  const first = new Map<string, Stay>(), last = new Map<string, Stay>();
  for (const s of stays) {
    if (!first.get(s.store) || s.start_date < first.get(s.store)!.start_date) first.set(s.store, s);
    if (!last.get(s.store) || s.start_date > last.get(s.store)!.start_date) last.set(s.store, s);
  }
  const yearAgo = addDays(today, -365);
  const opened = [...first.values()].filter((s) => s.start_date >= yearAgo && s.start_date <= today);
  const closed = [...last.values()].filter((s) => s.end_date && s.end_date >= yearAgo && s.end_date < today && !staying(s.store));
  const coming = [...first.values()].filter((s) => s.start_date > today);

  // quarterly movement since the opening year
  const q = (d: string) => `${d.slice(0, 4)} Q${Math.ceil(Number(d.slice(5, 7)) / 3)}`;
  const quarters = new Map<string, { o: number; c: number; net: number }>();
  for (const s of first.values()) if (s.start_date >= "2024-01-01" && s.start_date <= today) { const e = quarters.get(q(s.start_date)) ?? { o: 0, c: 0, net: 0 }; e.o++; e.net += s.sqm; quarters.set(q(s.start_date), e); }
  for (const s of last.values()) if (s.end_date && s.end_date < today && !staying(s.store)) { const e = quarters.get(q(s.end_date)) ?? { o: 0, c: 0, net: 0 }; e.c++; e.net -= s.sqm; quarters.set(q(s.end_date), e); }
  const qRows = [...quarters.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  // re-lets and lot changes over the last two years
  const byLot = [...stays].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const relets: string[] = [];
  const reshapes: string[] = [];
  const twoYears = addDays(today, -730);
  for (const s of byLot) {
    if (s.start_date < twoYears) continue;
    const prev = byLot.filter((p) => p !== s && p.store !== s.store && p.start_date < s.start_date && overlaps(p.unit, s.unit)).at(-1);
    if (!prev) continue;
    if (Math.abs(prev.sqm - s.sqm) / Math.max(prev.sqm, s.sqm) > 0.15) reshapes.push(L(`${s.unit}: ${titleCase(prev.store)} had ${sqm(prev.sqm)} m², ${titleCase(s.store)} took ${sqm(s.sqm)} m² from ${dateLabel(s.start_date, lang)}`, `${s.unit}: ${titleCase(prev.store)} ${sqm(prev.sqm)} m², ${titleCase(s.store)} menempati ${sqm(s.sqm)} m² mulai ${dateLabel(s.start_date, lang)}`));
    else relets.push(`${s.unit}: ${titleCase(prev.store)} → ${titleCase(s.store)} (${dateLabel(s.start_date, lang)})`);
  }

  // themes now vs a year ago (share of trading area)
  const themeShare = (day: string) => {
    const live = stays.filter((s) => s.start_date <= day && (!s.end_date || s.end_date >= day));
    const tot = live.reduce((a, s) => a + s.sqm, 0) || 1;
    return (th: string) => live.filter((s) => s.theme === th).reduce((a, s) => a + s.sqm, 0) / tot;
  };
  const fbNow = themeShare(today)("FOOD & BEVERAGE"), fbThen = themeShare(yearAgo)("FOOD & BEVERAGE");

  // vacancy by zone
  const zoneVac = [...new Set(units.map(zoneOf))].map((z) => {
    const zl = units.filter((u) => zoneOf(u) === z);
    const tot = zl.reduce((a, u) => a + u.sqm, 0);
    const vac = zl.filter((u) => u.status !== "occupied").reduce((a, u) => a + u.sqm, 0);
    return { z, tot, vac, lots: [...new Set(zl.filter((u) => u.status !== "occupied").map((u) => u.unit))] };
  }).filter((z) => z.vac > 0 && z.tot > 100).sort((a, b) => b.vac / b.tot - a.vac / a.tot);

  const list = (a: string[]) => a.map(titleCase).join(", ");

  // compare this week's lots with the website map
  const byUnit = new Map<string, { unit: string; store: string; status: string; sqm: number }>();
  for (const u of units) {
    const p = byUnit.get(u.unit);
    byUnit.set(u.unit, p ? { ...p, sqm: p.sqm + u.sqm, status: p.status === "occupied" ? p.status : u.status } : { unit: u.unit, store: u.store, status: u.status, sqm: u.sqm });
  }
  const vsFlyer = [...byUnit.values()].map((u) => { const fl = flyerOf(u.unit); return { ...u, st: flyerStatus(u.store, u.status, fl), was: fl.filter((f) => f !== COMING_SOON) }; });
  const fClosed = vsFlyer.filter((u) => u.st === "closed" && !isReserved(u.unit)), fNew = vsFlyer.filter((u) => u.st === "new"), fStill = vsFlyer.filter((u) => u.st === "vacant");
  const sumSqm = (a: { sqm: number }[]) => sqm(a.reduce((t, u) => t + u.sqm, 0));
  const andList = (a: string[], and: string) => (a.length > 1 ? `${a.slice(0, -1).join("; ")} ${and} ${a.at(-1)}` : a[0] ?? "");
  const flyerParts = [
    ...(fClosed.length ? [L(`${andList(fClosed.map((u) => `${u.was.join("/")} (${u.unit})`), "and")} ${fClosed.length === 1 ? "has" : "have"} closed since, ${sumSqm(fClosed)} m² in all.`, `${andList(fClosed.map((u) => `${u.was.join("/")} (${u.unit})`), "dan")} sudah tutup, total ${sumSqm(fClosed)} m².`)] : []),
    ...vsFlyer.filter((u) => u.st === "closed" && isReserved(u.unit)).map((u) => L(`${u.was.join("/")} (${u.unit}) is changing its scheme, not leaving; the occupancy database lists the lot as vacant for now.`, `${u.was.join("/")} (${u.unit}) ganti skema, bukan keluar; database okupansi mencatat unitnya kosong untuk sementara.`)),
    ...fNew.map((u) => L(`${titleCase(u.store)} took ${u.unit}, which the website map shows as ${u.was.length ? u.was.join("/") : "coming soon"}.`, `${titleCase(u.store)} mengisi ${u.unit}, yang di peta website tertulis ${u.was.length ? u.was.join("/") : "coming soon"}.`)),
    ...(fStill.length ? [L(`${fStill.length} lots the website map marks as coming soon are still empty (${sumSqm(fStill)} m²: ${fStill.map((u) => u.unit).join("; ")}).`, `${fStill.length} unit yang di peta website tertulis coming soon masih kosong (${sumSqm(fStill)} m²: ${fStill.map((u) => u.unit).join("; ")}).`)] : []),
  ];
  const insights: string[] = [
    occYearAgo != null
      ? L(`Operational occupancy is ${pct(k.occupancy, 1, lang)}, ${k.occupancy >= occYearAgo ? "up" : "down"} from ${pct(occYearAgo, 1, lang)} a year ago. ${sqm(k.vacantSqm)} m² sits empty across ${k.vacantLots} lots.`, `Okupansi operasional ${pct(k.occupancy, 1, lang)}, ${k.occupancy >= occYearAgo ? "naik" : "turun"} dari ${pct(occYearAgo, 1, lang)} setahun lalu. ${sqm(k.vacantSqm)} m² kosong di ${k.vacantLots} unit.`)
      : L(`Operational occupancy is ${pct(k.occupancy, 1, lang)}.`, `Okupansi operasional ${pct(k.occupancy, 1, lang)}.`),
    L(`In the last 12 months ${opened.length} stores opened (${list(opened.map((s) => s.store))}) and ${closed.length} closed (${list(closed.map((s) => s.store))}).`, `Dalam 12 bulan terakhir ${opened.length} toko buka (${list(opened.map((s) => s.store))}) dan ${closed.length} tutup (${list(closed.map((s) => s.store))}).`),
    ...(flyerParts.length ? [L("Against the website map: ", "Dibanding peta website: ") + flyerParts.join(" ")] : []),
    ...(coming.length ? [L(`Signed and opening: ${coming.map((s) => `${titleCase(s.store)} on ${s.unit} (${dateLabel(s.start_date, lang)})`).join(", ")}.`, `Sudah deal dan akan buka: ${coming.map((s) => `${titleCase(s.store)} di ${s.unit} (${dateLabel(s.start_date, lang)})`).join(", ")}.`)] : []),
    ...(zoneVac.length ? [L(`Vacancy is highest in ${x.zones[zoneVac[0].z] ?? titleCase(zoneVac[0].z)} at ${pct(zoneVac[0].vac / zoneVac[0].tot, 0, lang)} of its area (${zoneVac[0].lots.join(", ")}).`, `Kekosongan tertinggi di ${x.zones[zoneVac[0].z] ?? titleCase(zoneVac[0].z)}, ${pct(zoneVac[0].vac / zoneVac[0].tot, 0, lang)} dari luasnya (${zoneVac[0].lots.join(", ")}).`)] : []),
    L(`Food & beverage holds ${pct(fbNow, 1, lang)} of trading area, against ${pct(fbThen, 1, lang)} a year ago.`, `Makanan & minuman menempati ${pct(fbNow, 1, lang)} area beroperasi, dibanding ${pct(fbThen, 1, lang)} setahun lalu.`),
    ...(relets.length ? [L(`Lots that changed hands: ${relets.slice(-6).join("; ")}.`, `Unit yang berganti penyewa: ${relets.slice(-6).join("; ")}.`)] : []),
    ...(reshapes.length ? [L(`Layout changes (lots resized, merged or split): ${reshapes.slice(-4).join("; ")}.`, `Perubahan layout (unit diperbesar, digabung atau dipecah): ${reshapes.slice(-4).join("; ")}.`)] : []),
  ];

  // layout: lots with their history; mark lots that changed since the previous upload
  let changed = new Set<string>();
  if (snaps.length >= 2) {
    const [a, b] = await Promise.all([getSnapshotUnits(snaps[1].id), getSnapshotUnits(snaps[0].id)]);
    if (a.length && b.length) {
      const prev = new Map(a.map((u) => [u.unit, `${u.store}|${u.status}`]));
      changed = new Set(b.filter((u) => prev.get(u.unit) !== `${u.store}|${u.status}`).map((u) => u.unit));
    }
  }
  const lots: LotView[] = units.map((u) => ({
    unit: u.unit, zone: zoneOf(u), sqm: u.sqm, store: u.store, status: u.status, scheme: u.scheme, theme: u.theme, className: u.class_name, group: u.retail_group,
    start: u.start_date, end: tenants.find((tn) => tn.name === u.tenant)?.lease_end ?? u.end_date,
    rent: u.monthly_rent ? `${rp(u.monthly_rent, lang)} ${t.perMonth}` : null, sc: u.monthly_sc ? `${rp(u.monthly_sc, lang)} ${t.perMonth}` : null,
    changed: changed.has(u.unit), schemeChange: u.status === "vacant" && isReserved(u.unit),
    history: stays.filter((s) => overlaps(s.unit, u.unit)).sort((a, b) => b.start_date.localeCompare(a.start_date)).map((s) => ({ store: s.store, from: s.start_date, to: s.end_date })),
  }));

  // rent burden: what each revenue sharing tenant owes in rent and service charge against its sales, year to date
  const ytd = monthsBetween(yearStart, latest);
  const perf = tenantPerf(tenants, tm, ytd).filter((p) => p.status === "active");
  const peerIdx = new Map(rankInGroups(perf, "theme").map((r) => [r.id, r]));
  const burden = rentBurden(perf, terms, units, tenants, today).filter((b) => b.level !== "ok").sort((a, b) => b.costShare - a.costShare);
  const whyHeavy = (b: (typeof burden)[number]) => b.minBinding
    ? L("Minimum rent applies: sales too low to cover it", "Sewa minimum berlaku: omzet tidak cukup")
    : (b.pct ?? 0) > b.limits[0]
      ? L("The % share alone is above the yardstick", "Persentase kontrak saja sudah di atas patokan")
      : L(`Service charge (${rp(b.sc, lang)}/month) tips it over`, `Service charge (${rp(b.sc, lang)}/bulan) membuatnya lewat batas`);
  if (burden.length) insights.push(L(
    `${burden.filter((b) => b.level === "unsustainable").length} revenue sharing tenants owe more than they can carry in rent and service charge (${burden.filter((b) => b.level === "unsustainable").slice(0, 4).map((b) => titleCase(b.p.name)).join(", ")}), and ${burden.filter((b) => b.level === "stretched").length} more are stretched.`,
    `${burden.filter((b) => b.level === "unsustainable").length} tenant revenue sharing menanggung sewa dan service charge di atas kemampuannya (${burden.filter((b) => b.level === "unsustainable").slice(0, 4).map((b) => titleCase(b.p.name)).join(", ")}), dan ${burden.filter((b) => b.level === "stretched").length} lainnya sudah berat.`));

  const reminders = buildReminders(tenants, terms, special, today, lang);
  const actions = buildActions({ lang, today, tenants, units, special, reminders, stays, reserved }).filter((a) => a.page === "trends");

  return (
    <Shell>
      <div className="page-head">
        <div>
          <h1>{t.trends}</h1>
          <p className="muted">{x.trendsSub}</p>
        </div>
      </div>
      <div className="grid">
        <div className="card span-4">
          <div className="card-head"><h3>{t.history}</h3><span className="muted small">{monthLabel("2023-10-01", true, lang)} – {monthLabel(latest, true, lang)}</span></div>
          <TrendChart rows={kpis} lang={lang} t={{ tSales: t.tSales, tRev: t.tRev, tGap: t.tGap, tPsqm: t.tPsqm, tYield: t.tYield, lSales: t.lSales, lOwed: t.lOwed, lBooked: t.lBooked, lGap: t.lGap, lPsqm: t.lPsqm, lYield: t.lYield }} />
        </div>

        <div className="card span-2" id="occupancy">
          <div className="card-head"><h3>{x.occHistory}</h3><span className="muted small">{pct(k.occupancy, 1, lang)}</span></div>
          <div className="muted tiny" style={{ marginTop: -8 }}>{x.occHistorySub}</div>
          <OccChart rows={occ} lang={lang} />
        </div>

        <div className="card span-2">
          <div className="card-head"><h3>{x.movement}</h3></div>
          <table className="table compact">
            <thead><tr><th></th><th className="r">{x.opened}</th><th className="r">{x.closedQ}</th><th className="r">{x.net}</th></tr></thead>
            <tbody>
              {qRows.map(([qq, e]) => <tr key={qq}><td>{qq}</td><td className="r up">{e.o || ""}</td><td className="r down">{e.c || ""}</td><td className={"r " + (e.net >= 0 ? "up" : "down")}>{e.net >= 0 ? "+" : ""}{sqm(e.net)}</td></tr>)}
            </tbody>
          </table>
        </div>

        <div className="card span-4" id="layout">
          <div className="card-head"><h3>{x.layout}</h3><span className="muted small">{x.layoutSub}</span></div>
          <MallLayout lots={lots} today={today} lang={lang} l={{ colorBy: x.colorBy, by: x.by, vacant: x.vacant, upcoming: x.upcoming, other: x.other, ends6: x.ends6, ends12: x.ends12, later: x.later, lotHistory: x.lotHistory, zones: x.zones, themes: x.themes, schemes: t.schemes, changedSince: x.changedSince, rent: t.colRent, sc: L("Service charge", "Service charge"), lease: L("Lease", "Sewa"), sqm: "m²", flyer: x.flyerSt, onFlyer: x.onFlyer, notOnMap: x.notOnMap, zoom: x.zoom, places: x.places, future: x.future }} />
          <p className="muted tiny">{x.flyerNote}</p>
        </div>

        <div className="card span-2" id="insights">
          <div className="card-head"><h3>{x.insights}</h3></div>
          <ul className="insights">{insights.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </div>

        <div className="card span-2">
          <div className="card-head"><h3>{t.movers}</h3><span className="muted small">{monthLabel(latest, true, lang)} {t.vs} {monthLabel(shiftMonth(latest, -12), true, lang)}</span></div>
          <div className="movers">
            <div>
              <div className="movers-h up">{t.growing}</div>
              {movers.slice(-5).reverse().map((r) => <div key={r.tenant_id} className="mover"><span>{titleCase(r.name)}</span><b className="up">+{pct(r.yoy, 0, lang)}</b></div>)}
            </div>
            <div>
              <div className="movers-h down">{t.declining}</div>
              {movers.slice(0, 5).map((r) => <div key={r.tenant_id} className="mover"><span>{titleCase(r.name)}</span><b className="down">{pct(r.yoy, 0, lang)}</b></div>)}
            </div>
          </div>
        </div>


        <div className="card span-4" id="burden">
          <div className="card-head">
            <div><h3>{L("Rent too heavy for sales", "Sewa terlalu berat dibanding omzet")}</h3><div className="muted tiny">{L(`Revenue sharing tenants, ${monthLabel(yearStart, false, lang)}–${monthLabel(latest, true, lang)}. Rent owed under the lease plus service charge, as a share of the tenant's sales.`, `Tenant revenue sharing, ${monthLabel(yearStart, false, lang)}–${monthLabel(latest, true, lang)}. Sewa terutang sesuai kontrak ditambah service charge, sebagai porsi dari omzet tenant.`)}</div></div>
            <span className="muted small">{burden.length} {L("tenants", "tenant")}</span>
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr>
                <th>{L("Tenant", "Tenant")}</th><th className="r">{L("Sales / month", "Omzet / bulan")}</th><th className="r">{L("vs peers", "vs grup")}</th><th className="r">{L("Contract share", "Persentase kontrak")}</th>
                <th className="r">{L("Rent ÷ sales", "Sewa ÷ omzet")}</th><th className="r">{L("Rent + SC ÷ sales", "Sewa + SC ÷ omzet")}</th><th className="r">{L("After relief", "Setelah keringanan")}</th><th>{L("Verdict", "Penilaian")}</th><th>{L("Why", "Penyebab")}</th>
              </tr></thead>
              <tbody>
                {burden.map((b) => (
                  <tr key={b.p.id}>
                    <td><b>{titleCase(b.p.name)}</b> <span className="muted tiny">{titleCase(b.p.class_name)}</span></td>
                    <td className="r">{rp(b.p.avg, lang)}</td>
                    <td className="r">{peerIdx.get(b.p.id)?.peers! > 1 ? Math.round(peerIdx.get(b.p.id)!.index) : "–"}</td>
                    <td className="r">{b.pct == null ? "–" : pct(b.pct, 0, lang)}</td>
                    <td className="r">{pct(b.rentShare, 1, lang)}</td>
                    <td className="r"><b>{pct(b.costShare, 1, lang)}</b></td>
                    <td className="r muted">{pct(b.paidShare, 1, lang)}</td>
                    <td><Pill tone={b.level === "unsustainable" ? "red" : "orange"}>{b.level === "unsustainable" ? L("Can't carry it", "Tidak sanggup") : L("Stretched", "Berat")}</Pill></td>
                    <td className="muted tiny" style={{ whiteSpace: "normal", minWidth: 150 }}>{whyHeavy(b)}</td>
                  </tr>
                ))}
                {!burden.length && <tr><td colSpan={9} className="muted">{t.nothing}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="muted tiny">{L("Yardstick for outlet tenants: total occupancy cost above 15% of sales is stretched and above 25% can't be carried for long; food & beverage 20% and 30%. \"After relief\" uses the rent actually billed after discounts and waivers. \"vs peers\" is sales per m² against the median of the same area type and theme (100 = median).", "Patokan tenant outlet: total biaya sewa di atas 15% omzet sudah berat dan di atas 25% tidak bisa ditanggung lama; makanan & minuman 20% dan 30%. \"Setelah keringanan\" memakai sewa yang benar-benar ditagih setelah diskon dan pembebasan. \"vs grup\" adalah omzet per m² dibanding median tipe area dan tema yang sama (100 = median).")}</p>
        </div>
        <Actions title={x.recActions} sub={x.fromData} items={actions} />
      </div>
    </Shell>
  );
}
