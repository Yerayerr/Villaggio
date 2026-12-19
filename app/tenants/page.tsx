import Link from "next/link";
import Shell from "@/components/Shell";
import FilterSelect from "@/components/FilterSelect";
import Actions from "@/components/Actions";
import { Avatar, Pill } from "@/components/ui";
import { getLeaseTerms, getMonthlyKpis, getSpecialTerms, getTenantMonths, getTenants, getUnitHistory, getUnits } from "@/lib/data";
import { dateLabel, groupLabel, pct, rp, rpFull, shiftMonth, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import { buildActions } from "@/lib/insights";
import { buildReminders } from "@/lib/reminders";
import { THEMES, addDays, jakartaToday } from "@/lib/leasing";

export const dynamic = "force-dynamic";

const SORT_KEYS = ["sales", "yoy", "psqm", "rent", "lease", "gap", "name"];
const SCHEMES = ["revenue_sharing", "stepped", "flat", "flat_short"];
const SLICES = ["active", "ended", "ending", "all"];
const AREA_ORDER = ["SPECIALTY STORE (<=20)", "SPECIALTY STORE (>20-70)", "SPECIALTY STORE (>70-100)", "SPECIALTY STORE (>100-300)", "LARGE STORE"];

type SP = { q?: string; sort?: string; slice?: string; status?: string; scheme?: string; exp?: string; area?: string; theme?: string; group?: string };

export default async function Tenants({ searchParams }: { searchParams: Promise<SP> }) {
  const { lang, t, x } = await getLang();
  const sp = await searchParams;
  const sort = SORT_KEYS.includes(sp.sort ?? "") ? sp.sort! : "sales";
  const slice = SLICES.includes(sp.slice ?? sp.status ?? "") ? (sp.slice ?? sp.status)! : "active";
  const scheme = SCHEMES.includes(sp.scheme ?? "") ? sp.scheme! : "all";
  const exp = sp.exp === "yes" || sp.exp === "no" ? sp.exp : "all";
  const area = sp.area ?? "all";
  const theme = sp.theme ?? "all";
  const group = sp.group ?? "all";
  const q = (sp.q ?? "").trim().toLowerCase();
  const today = jakartaToday();
  const in30 = addDays(today, 31);

  const [kpis, tenants, units, special, terms, stays] = await Promise.all([getMonthlyKpis(), getTenants(), getUnits(), getSpecialTerms(), getLeaseTerms(), getUnitHistory()]);
  const latest = kpis.filter((k) => k.sales > 0).at(-1)!.month;
  const tm = await getTenantMonths(shiftMonth(latest, -23), latest);
  const cut = shiftMonth(latest, -11);

  // filters first, then the active / ended / ending slice
  const filtered = tenants
    .filter((r) => scheme === "all" || r.scheme === scheme)
    .filter((r) => exp === "all" || (exp === "yes" ? r.experience === true : r.experience === false))
    .filter((r) => area === "all" || (area === "SPECIALTY" ? (r.area_type ?? "").startsWith("SPECIALTY") : r.area_type === area))
    .filter((r) => theme === "all" || r.theme === theme)
    .filter((r) => group === "all" || r.retail_group === group)
    .filter((r) => !q || r.name.toLowerCase().includes(q) || (r.category ?? "").includes(q) || (r.class_name ?? "").toLowerCase().includes(q) || (r.unit ?? "").toLowerCase().includes(q));
  const inSlice = (r: (typeof tenants)[number], s: string) =>
    s === "all" ? true : s === "ending" ? r.status === "active" && !!r.lease_end && r.lease_end >= today && r.lease_end <= in30 : r.status === s;
  const counts = Object.fromEntries(SLICES.map((s) => [s, filtered.filter((r) => inSlice(r, s)).length]));

  const rows = filtered.filter((r) => inSlice(r, slice)).map((r) => {
    const mine = tm.filter((m) => m.tenant_id === r.id);
    const l12 = mine.filter((m) => m.month >= cut);
    const p12 = mine.filter((m) => m.month < cut);
    const sales = l12.reduce((a, m) => a + (m.sales ?? 0), 0);
    const prev = p12.reduce((a, m) => a + (m.sales ?? 0), 0);
    const booked = l12.reduce((a, m) => a + (m.booked ?? 0), 0);
    const owed = l12.reduce((a, m) => a + (m.owed ?? 0), 0);
    const months = l12.filter((m) => (m.sales ?? 0) > 0).length;
    const rs = r.scheme === "revenue_sharing";
    return { r, rs, sales, yoy: prev && months === 12 ? sales / prev - 1 : null, psqm: r.sqm && months ? sales / months / r.sqm : null, gap: owed - booked, rent: rs ? (months ? booked / months : null) : r.monthly_rent };
  });
  const cmp: Record<string, (a: any, b: any) => number> = {
    sales: (a, b) => b.sales - a.sales || (b.rent ?? 0) - (a.rent ?? 0),
    yoy: (a, b) => (b.yoy ?? -9) - (a.yoy ?? -9),
    psqm: (a, b) => (b.psqm ?? 0) - (a.psqm ?? 0),
    rent: (a, b) => (b.rent ?? 0) - (a.rent ?? 0),
    lease: (a, b) => (a.r.lease_end ?? "9999").localeCompare(b.r.lease_end ?? "9999"),
    gap: (a, b) => b.gap - a.gap,
    name: (a, b) => a.r.name.localeCompare(b.r.name),
  };
  rows.sort(cmp[slice === "ending" && !sp.sort ? "lease" : sort]);

  const keep = { ...(q ? { q } : {}), ...(scheme !== "all" ? { scheme } : {}), ...(exp !== "all" ? { exp } : {}), ...(area !== "all" ? { area } : {}), ...(theme !== "all" ? { theme } : {}), ...(group !== "all" ? { group } : {}) };
  const link = (o: Record<string, string>) => "/tenants?" + new URLSearchParams({ ...keep, slice, sort, ...o }).toString();
  const dash = <span className="muted">–</span>;
  const areas = AREA_ORDER.filter((a) => tenants.some((r) => r.area_type === a));
  const groups = [...new Set(tenants.map((r) => r.retail_group).filter(Boolean) as string[])].sort();
  const reminders = buildReminders(tenants, terms, special, today, lang);
  const actions = buildActions({ lang, today, tenants, units, special, reminders, stays }).filter((a) => a.page === "tenants");
  const anyFilter = Object.keys(keep).length > 0;

  return (
    <Shell>
      <div className="page-head">
        <div>
          <h1>{t.tenants}</h1>
          <p className="muted">{x.tenantsSub}</p>
        </div>
        <form className="head-actions" action="/tenants">
          <input className="btn btn-outline input" name="q" defaultValue={sp.q ?? ""} placeholder={t.searchPh} />
          {Object.entries({ ...keep, slice, sort }).filter(([k]) => k !== "q").map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <button className="btn btn-primary">{t.searchBtn}</button>
        </form>
      </div>
      <div className="grid">
        <div className="card span-4">
          <div className="filters">
            <FilterSelect name="scheme" label={x.fScheme} value={scheme} options={[{ value: "all", label: x.any }, ...SCHEMES.map((s) => ({ value: s, label: t.schemes[s] }))]} />
            <FilterSelect name="exp" label={x.fExp} value={exp} options={[{ value: "all", label: x.any }, { value: "yes", label: x.expYes }, { value: "no", label: x.expNo }]} />
            <FilterSelect name="area" label={x.fArea} value={area} options={[{ value: "all", label: x.any }, { value: "SPECIALTY", label: lang === "id" ? "Semua specialty store" : "All specialty stores" }, ...areas.map((a) => ({ value: a, label: titleCase(a) }))]} />
            <FilterSelect name="theme" label={x.fTheme} value={theme} options={[{ value: "all", label: x.any }, ...THEMES.map((th) => ({ value: th, label: x.themes[th] }))]} />
            <FilterSelect name="group" label={x.groups} value={group} options={[{ value: "all", label: x.any }, ...groups.map((g) => ({ value: g, label: groupLabel(g) }))]} />
            {anyFilter && <Link href={`/tenants?slice=${slice}`} className="btn btn-outline btn-sm clear">{x.clear}</Link>}
          </div>
          <div className="chips">
            {SLICES.map((s) => <Link key={s} className={"chip" + (s === slice ? " chip-on" : "")} href={link({ slice: s })}>{x.slices[s]} <span className="chip-n">{counts[s]}</span></Link>)}
          </div>
          <div className="chips">
            {SORT_KEYS.map((k) => <Link key={k} className={"chip chip-sm" + (k === sort ? " chip-on" : "")} href={link({ sort: k })}>{t.sorts[k]}</Link>)}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>{t.colTenant}</th><th>{t.colScheme}</th><th>{x.colTheme}</th><th>{t.colUnit}</th><th className="r">{t.colSqm}</th><th className="r">{t.colSales}</th><th className="r">{t.colGrowth}</th><th className="r">{t.colRent}</th><th className="r">{t.colGap}</th><th>{t.colLease}</th></tr>
              </thead>
              <tbody>
                {rows.map(({ r, rs, sales, yoy, gap, rent }) => (
                  <tr key={r.id}>
                    <td>
                      <div className="cell-name"><Avatar name={r.name} /><div>
                        <div className="list-title">{titleCase(r.name)} {r.status === "ended" ? <Pill tone="grey">{x.slices.ended}</Pill> : null}</div>
                        <div className="muted tiny">
                          {titleCase(r.class_name ?? r.category ?? "")}{r.retail_group ? ` · ${groupLabel(r.retail_group)}` : ""}{r.experience ? " · ★ " + x.expYes : ""}
                          {r.contract_type === "renewal" ? <> · <span className="tag-renewal">{t.contractRenewal}{r.contract_start ? ` ${dateLabel(r.contract_start, lang)}` : ""}</span></> : null}
                        </div>
                      </div></div>
                    </td>
                    <td><Pill tone={rs ? "green" : r.scheme === "stepped" ? "blue" : "grey"}>{t.schemes[r.scheme]}</Pill></td>
                    <td className="small">{r.theme ? x.themes[r.theme] ?? titleCase(r.theme) : "–"}<div className="muted tiny">{r.area_type ? titleCase(r.area_type) : ""}</div></td>
                    <td className="muted">{r.unit ?? "–"}</td>
                    <td className="r">{r.sqm ? r.sqm.toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 0 }) : "–"}</td>
                    <td className="r">{rs && sales ? <b title={rpFull(sales, lang)}>{rp(sales, lang)}</b> : dash}</td>
                    <td className="r">{yoy == null ? dash : yoy >= 0 ? <span className="up">+{pct(yoy, 0, lang)}</span> : <span className="down">{pct(yoy, 0, lang)}</span>}</td>
                    <td className="r" title={rent ? rpFull(rent, lang) : undefined}>{rent ? rp(rent, lang) : dash}</td>
                    <td className="r">{gap > 1e6 ? <span className="down">{rp(gap, lang)}</span> : dash}</td>
                    <td>{r.lease_end ? (r.lease_end < today && r.status === "active" ? <Pill tone="orange">{dateLabel(r.lease_end, lang)}</Pill> : r.status === "active" && r.lease_end <= in30 ? <Pill tone="red">{dateLabel(r.lease_end, lang)}</Pill> : dateLabel(r.lease_end, lang)) : "–"}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={10} className="muted">{t.nothing}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="muted tiny">{t.tenantsFoot(rows.length)}</p>
        </div>
        <Actions title={x.recActions} sub={x.fromData} items={actions} />
      </div>
    </Shell>
  );
}
