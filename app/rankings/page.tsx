import Shell from "@/components/Shell";
import Actions from "@/components/Actions";
import FilterSelect from "@/components/FilterSelect";
import { Pill } from "@/components/ui";
import { getMonthlyKpis, getTenantMonths, getTenants } from "@/lib/data";
import { dateLabel, monthLabel, pct, rp, shiftMonth, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import type { Action } from "@/lib/insights";
import { addDays, jakartaToday } from "@/lib/leasing";
import { median, monthsBetween, rankInGroups, tenantPerf, type Ranked } from "@/lib/perf";

export const dynamic = "force-dynamic";

/** "SPECIALTY STORE (>100-300)" → "Specialty 100–300 m²", "LARGE STORE" → "Large store" */
const areaLabel = (a: string) => {
  const m = a.match(/\((<=|>)?\s*(\d+)(?:\s*-\s*(\d+))?\)/);
  if (!/SPECIALTY/i.test(a) || !m) return titleCase(a).replace("Large Store", "Large store");
  return m[3] ? `Specialty ${m[2]}–${m[3]} m²` : `Specialty ${m[1] === "<=" ? "≤" : ">"}${m[2]} m²`;
};

function IndexPill({ v, lang }: { v: number; lang: "en" | "id" }) {
  const tone = v >= 120 ? "green" : v >= 90 ? "grey" : v >= 70 ? "orange" : "red";
  return <Pill tone={tone}>{Math.round(v).toLocaleString(lang === "id" ? "id-ID" : "en-US")}</Pill>;
}

export default async function Rankings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { lang, t, x } = await getLang();
  const L = (en: string, id: string) => (lang === "id" ? id : en);
  const today = jakartaToday();
  const [kpis, tenants] = await Promise.all([getMonthlyKpis(), getTenants()]);
  const latest = kpis.filter((k) => k.sales > 0).at(-1)?.month ?? today.slice(0, 7) + "-01";
  const yearStart = latest.slice(0, 4) + "-01-01";

  // period: year to date (default), last 3 months, or one month
  const periodOpts = [
    { value: "all", label: L(`${monthLabel(yearStart, false, lang)}–${monthLabel(latest, true, lang)} (year to date)`, `${monthLabel(yearStart, false, lang)}–${monthLabel(latest, true, lang)} (sejak awal tahun)`) },
    { value: "last3", label: L(`Last 3 months (${monthLabel(shiftMonth(latest, -2), false, lang)}–${monthLabel(latest, true, lang)})`, `3 bulan terakhir (${monthLabel(shiftMonth(latest, -2), false, lang)}–${monthLabel(latest, true, lang)})`) },
    ...monthsBetween(shiftMonth(latest, -11), latest).reverse().map((m) => ({ value: m.slice(0, 7), label: monthLabel(m, true, lang) })),
  ];
  const period = periodOpts.some((o) => o.value === sp.period) ? sp.period! : "all";
  const months = period === "all" ? monthsBetween(yearStart, latest) : period === "last3" ? monthsBetween(shiftMonth(latest, -2), latest) : [period + "-01"];
  const periodLabel = periodOpts.find((o) => o.value === period)!.label;
  const by: "theme" | "class" = sp.by === "class" ? "class" : "theme";

  const rows = await getTenantMonths(shiftMonth(months[0], -12), months.at(-1)!);
  const perf = tenantPerf(tenants, rows, months).filter((p) => p.status === "active");
  const ranked = rankInGroups(perf, by);
  const mallMed = median(perf.map((p) => p.psm));

  const areas = [...new Set(perf.map((p) => p.area_type))].sort();
  const themes = [...new Set(perf.map((p) => p.theme))].sort();
  const fArea = areas.includes(sp.area ?? "") ? sp.area! : "all";
  const fTheme = themes.includes(sp.theme ?? "") ? sp.theme! : "all";
  const shown = ranked.filter((p) => (fArea === "all" || p.area_type === fArea) && (fTheme === "all" || p.theme === fTheme));
  const overall = [...shown].sort((a, b) => b.psm - a.psm);

  const groupName = (p: Ranked) => `${areaLabel(p.area_type)} · ${by === "class" ? titleCase(p.class_name) : x.themes[p.theme] ?? titleCase(p.theme)}`;
  const groups = [...new Set(shown.map((p) => p.group))]
    .map((g) => shown.filter((p) => p.group === g).sort((a, b) => a.rank - b.rank))
    .sort((a, b) => b.length - a.length || b[0].psm - a[0].psm);
  const multi = groups.filter((g) => g.length > 1), single = groups.filter((g) => g.length === 1).map((g) => g[0]);

  const money = (v: number) => (v >= 1e9 ? rp(v, lang, 2) : `Rp ${(v / 1e6).toLocaleString(lang === "id" ? "id-ID" : "en-US", { minimumFractionDigits: v < 1e7 ? 2 : 1, maximumFractionDigits: v < 1e7 ? 2 : 1 })} ${lang === "id" ? "juta" : "million"}`);
  const mio = (v: number) => (v / 1e6).toLocaleString(lang === "id" ? "id-ID" : "en-US", { minimumFractionDigits: v < 1e7 ? 2 : 1, maximumFractionDigits: v < 1e7 ? 2 : 1 });
  const ahead = shown.filter((p) => p.peers > 1 && p.index >= 120).length, behind = shown.filter((p) => p.peers > 1 && p.index < 80).length;
  const best = overall[0];

  // actions worked out from the ranking
  const actions: Action[] = [];
  const weakEnding = shown.filter((p) => p.peers > 1 && p.index < 70 && p.lease_end && p.lease_end >= today && p.lease_end <= addDays(today, 365)).sort((a, b) => a.index - b.index);
  if (weakEnding.length) actions.push({
    page: "rankings", href: "/rankings#groups",
    title: L(`Review ${weakEnding.length} weak performers before their leases end`, `Tinjau ${weakEnding.length} tenant lemah sebelum sewanya berakhir`),
    detail: weakEnding.slice(0, 4).map((p) => L(`${titleCase(p.name)} sells ${Math.round(p.index)}% of its peer median (lease ends ${dateLabel(p.lease_end, lang)})`, `${titleCase(p.name)} menjual ${Math.round(p.index)}% dari median grupnya (sewa berakhir ${dateLabel(p.lease_end, lang)})`)).join("; ") + ".",
  });
  const keepers = shown.filter((p) => p.peers > 1 && p.rank === 1 && p.lease_end && p.lease_end <= addDays(today, 548)).sort((a, b) => (a.lease_end ?? "").localeCompare(b.lease_end ?? ""));
  if (keepers.length) actions.push({
    page: "rankings", href: "/rent-changes#renewals",
    title: L("Start renewal talks early with group leaders whose leases end within 18 months", "Mulai pembicaraan perpanjangan lebih awal dengan pemimpin grup yang sewanya berakhir dalam 18 bulan"),
    detail: keepers.slice(0, 5).map((p) => `${titleCase(p.name)} (${dateLabel(p.lease_end, lang)})`).join(", ") + ".",
  });
  const slipping = shown.filter((p) => p.index >= 110 && p.yoy != null && p.yoy < -0.15).sort((a, b) => (a.yoy ?? 0) - (b.yoy ?? 0));
  if (slipping.length) actions.push({
    page: "rankings", href: "/trends",
    title: L("Check strong tenants whose sales are falling", "Cek tenant kuat yang omzetnya turun"),
    detail: slipping.slice(0, 5).map((p) => `${titleCase(p.name)} ${pct(p.yoy, 0, lang)}`).join(", ") + L(" against the same months last year.", " dibanding bulan yang sama tahun lalu."),
  });

  const byHref = (b: "theme" | "class") => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (v && k !== "by") q.set(k, v);
    if (b === "class") q.set("by", "class");
    const qs = q.toString();
    return "/rankings" + (qs ? "?" + qs : "");
  };
  const hasFilters = fArea !== "all" || fTheme !== "all" || period !== "all";
  return (
    <Shell>
      <div className="page-head">
        <div>
          <h1>{t.rankings}</h1>
          <p className="muted">{L("Revenue sharing tenants ranked by sales per m² per month, across the mall and against tenants of the same area type and theme or class.", "Tenant revenue sharing diurutkan menurut omzet per m² per bulan, di seluruh mal dan dibanding tenant dengan tipe area dan tema atau kelas yang sama.")}</p>
        </div>
      </div>
      <div className="filters">
        <FilterSelect name="period" label={L("Period", "Periode")} value={period} options={periodOpts} />
        <FilterSelect name="area" label={x.fArea} value={fArea} options={[{ value: "all", label: x.any }, ...areas.map((a) => ({ value: a, label: areaLabel(a) }))]} />
        <FilterSelect name="theme" label={x.fTheme} value={fTheme} options={[{ value: "all", label: x.any }, ...themes.map((a) => ({ value: a, label: x.themes[a] ?? titleCase(a) }))]} />
        {hasFilters ? <a className="btn btn-outline btn-sm clear" href="/rankings">{x.clear}</a> : null}
      </div>

      <div className="summary">
        <div className="card stat featured">
          <div className="stat-head"><span>{L("Best in the mall", "Terbaik di mal")}</span></div>
          <div className="stat-value">{best ? titleCase(best.name) : "–"}</div>
          <div className="delta">{best ? `${money(best.psm)} / m² / ${L("month", "bulan")}` : ""}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{L("Median sales per m²", "Median omzet per m²")}</span></div>
          <div className="stat-value">{money(mallMed)}</div>
          <div className="delta muted">{L(`per month, ${perf.length} tenants`, `per bulan, ${perf.length} tenant`)}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{L("Ahead of their peers", "Unggul di grupnya")}</span></div>
          <div className="stat-value up">{ahead}</div>
          <div className="delta muted">{L("at least 20% above their group median", "minimal 20% di atas median grup")}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{L("Behind their peers", "Tertinggal di grupnya")}</span></div>
          <div className="stat-value down">{behind}</div>
          <div className="delta muted">{L("more than 20% below their group median", "lebih dari 20% di bawah median grup")}</div>
        </div>
      </div>

      <div className="grid">
        <div className="span-4 section-row" id="groups">
          <div>
            <h2 className="section-h">{L("Top performers within each peer group", "Kinerja terbaik di tiap grup pembanding")}</h2>
            <p className="muted small">{by === "class" ? L("Tenants with the same area type and the same class.", "Tenant dengan tipe area dan kelas yang sama.") : L("Tenants with the same area type and the same theme.", "Tenant dengan tipe area dan tema yang sama.")}</p>
          </div>
          <div className="filter"><span className="muted tiny">{L("Peer group", "Grup pembanding")}</span><div className="seg"><a href={byHref("theme")} className={by === "theme" ? "on" : ""}>{L("Area type + theme", "Tipe area + tema")}</a><a href={byHref("class")} className={by === "class" ? "on" : ""}>{L("Area type + class", "Tipe area + kelas")}</a></div></div>
        </div>
        {multi.map((g) => {
          const max = Math.max(...g.map((p) => p.psm));
          return (
            <div key={g[0].group} className="card span-2">
              <div className="card-head"><div><h3>{groupName(g[0])}</h3><div className="muted tiny">{L(`${g.length} tenants · median ${money(g[0].median)} / m² / month`, `${g.length} tenant · median ${money(g[0].median)} / m² / bulan`)}</div></div></div>
              <ul className="rank-list">
                {g.map((p) => (
                  <li key={p.id}>
                    <div className={"rank" + (p.rank === 1 ? " gold" : "")}>{p.rank}</div>
                    <div className="grow">
                      <div className="rank-line"><span className="list-title">{titleCase(p.name)}</span><span className="small"><b>{money(p.psm)}</b> <span className="muted tiny">/ m²</span></span></div>
                      <div className="rbar"><span style={{ width: `${Math.max(3, (p.psm / max) * 100)}%` }} className={p.index >= 100 ? "above" : "below"} /></div>
                    </div>
                    <IndexPill v={p.index} lang={lang} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {single.length ? (
          <div className="card span-4">
            <div className="card-head"><h3>{L("No peer in the same group", "Tanpa pembanding di grup yang sama")}</h3><span className="muted small">{L("compared with the mall median instead", "dibanding median mal")}</span></div>
            <div className="chips">{single.map((p) => <span key={p.id} className="chip chip-sm">{titleCase(p.name)} · {groupName(p)} · {money(p.psm)} / m² · {mallMed ? Math.round((p.psm / mallMed) * 100) : "–"}</span>)}</div>
          </div>
        ) : null}

        <div className="card span-4" id="overall">
          <div className="card-head"><h3>{L("Overall ranking", "Peringkat keseluruhan")}</h3><span className="muted small">{periodLabel}</span></div>
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr>
                <th>#</th><th>{L("Tenant", "Tenant")}</th><th>{L("Peer group", "Grup pembanding")}</th>
                <th className="r">{L("Sales / m² / month", "Omzet / m² / bulan")}</th><th className="r">{L("Sales / month", "Omzet / bulan")}</th>
                <th className="r">{L("vs mall median", "vs median mal")}</th><th className="r">{L("Rank in group", "Peringkat di grup")}</th><th className="r">{L("vs peer median", "vs median grup")}</th><th className="r">{L("vs last year", "vs tahun lalu")}</th>
              </tr></thead>
              <tbody>
                {overall.map((p, i) => (
                  <tr key={p.id}>
                    <td>{i + 1}</td>
                    <td><b>{titleCase(p.name)}</b> <span className="muted tiny">{p.sqm.toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 0 })} m²</span></td>
                    <td className="muted" style={{ whiteSpace: "normal", minWidth: 150 }}>{groupName(p)}</td>
                    <td className="r"><b>{mio(p.psm)}</b></td>
                    <td className="r">{mio(p.avg)}</td>
                    <td className="r">{mallMed ? Math.round((p.psm / mallMed) * 100) : "–"}</td>
                    <td className="r">{p.peers > 1 ? `${p.rank} / ${p.peers}` : <span className="muted tiny">{L("no peer", "tanpa pembanding")}</span>}</td>
                    <td className="r">{p.peers > 1 ? <IndexPill v={p.index} lang={lang} /> : "–"}</td>
                    <td className={"r " + ((p.yoy ?? 0) >= 0 ? "up" : "down")}>{p.yoy == null ? <span className="muted">–</span> : `${p.yoy >= 0 ? "+" : ""}${pct(p.yoy, 0, lang)}`}</td>
                  </tr>
                ))}
                {!overall.length && <tr><td colSpan={9} className="muted">{t.nothing}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="muted tiny">{L("Amounts in Rp million. Sales per m² per month = sales in the period ÷ store area ÷ months with sales. 100 = the median. Fixed rent tenants don't report sales to us, so they can't be ranked. Tenants whose lease has ended are left out.", "Nilai dalam Rp juta. Omzet per m² per bulan = omzet periode ÷ luas toko ÷ bulan beroperasi. 100 = median. Tenant sewa tetap tidak melaporkan omzet, jadi tidak bisa diperingkat. Tenant yang sewanya sudah berakhir tidak dihitung.")}</p>
        </div>

        <Actions title={x.recActions} sub={L("From the ranking", "Dari peringkat")} items={actions} />
      </div>
    </Shell>
  );
}
