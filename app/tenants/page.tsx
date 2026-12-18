import Link from "next/link";
import Shell from "@/components/Shell";
import { Avatar, Pill } from "@/components/ui";
import { getMonthlyKpis, getRecommendations, getTenantMonths, getTenants } from "@/lib/data";
import { dateLabel, monthLabel, pct, rp, rpFull, shiftMonth, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";

export const dynamic = "force-dynamic";

const SORT_KEYS = ["sales", "yoy", "psqm", "rent", "lease", "gap", "name"];
const SCHEMES = ["all", "revenue_sharing", "stepped", "flat", "flat_short"];

export default async function Tenants({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string; status?: string; scheme?: string }> }) {
  const { lang, t } = await getLang();
  const sp = await searchParams;
  const sort = SORT_KEYS.includes(sp.sort ?? "") ? sp.sort! : "sales";
  const status = sp.status ?? "active";
  const scheme = SCHEMES.includes(sp.scheme ?? "") ? sp.scheme! : "all";
  const q = (sp.q ?? "").trim().toLowerCase();

  const [kpis, tenants, recs] = await Promise.all([getMonthlyKpis(), getTenants(), getRecommendations()]);
  const latest = kpis.filter((k) => k.sales > 0).at(-1)!.month;
  const from = shiftMonth(latest, -23);
  const tm = await getTenantMonths(from, latest);
  const cut = shiftMonth(latest, -11);
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

  const rows = tenants
    .filter((x) => (status === "all" ? true : x.status === status))
    .filter((x) => scheme === "all" || x.scheme === scheme)
    .filter((x) => !q || x.name.toLowerCase().includes(q) || (x.category ?? "").includes(q) || (x.unit ?? "").toLowerCase().includes(q))
    .map((x) => {
      const mine = tm.filter((r) => r.tenant_id === x.id);
      const l12 = mine.filter((r) => r.month >= cut);
      const p12 = mine.filter((r) => r.month < cut);
      const sales = l12.reduce((a, r) => a + (r.sales ?? 0), 0);
      const prev = p12.reduce((a, r) => a + (r.sales ?? 0), 0);
      const booked = l12.reduce((a, r) => a + (r.booked ?? 0), 0);
      const owed = l12.reduce((a, r) => a + (r.owed ?? 0), 0);
      const months = l12.filter((r) => (r.sales ?? 0) > 0).length;
      const rs = x.scheme === "revenue_sharing";
      return { x, rs, sales, yoy: prev && months === 12 ? sales / prev - 1 : null, psqm: x.sqm && months ? sales / months / x.sqm : null, gap: owed - booked, booked, rent: rs ? (months ? booked / months : null) : x.monthly_rent };
    });

  const cmp: Record<string, (a: any, b: any) => number> = {
    sales: (a, b) => b.sales - a.sales || (b.rent ?? 0) - (a.rent ?? 0),
    yoy: (a, b) => (b.yoy ?? -9) - (a.yoy ?? -9),
    psqm: (a, b) => (b.psqm ?? 0) - (a.psqm ?? 0),
    rent: (a, b) => (b.rent ?? 0) - (a.rent ?? 0),
    lease: (a, b) => (a.x.lease_end ?? "9999").localeCompare(b.x.lease_end ?? "9999"),
    gap: (a, b) => b.gap - a.gap,
    name: (a, b) => a.x.name.localeCompare(b.x.name),
  };
  rows.sort(cmp[sort]);
  const link = (o: Record<string, string>) => "/tenants?" + new URLSearchParams({ ...(q ? { q } : {}), sort, status, scheme, ...o }).toString();
  const dash = <span className="muted">–</span>;

  return (
    <Shell openActions={recs.filter((r) => r.status !== "done").length}>
      <div className="page-head">
        <div>
          <h1>{t.tenants}</h1>
          <p className="muted">{t.tenantsSub(monthLabel(latest, true, lang))}</p>
        </div>
        <form className="head-actions" action="/tenants">
          <input className="btn btn-outline input" name="q" defaultValue={sp.q ?? ""} placeholder={t.searchPh} />
          <input type="hidden" name="sort" value={sort} />
          <input type="hidden" name="status" value={status} />
          <input type="hidden" name="scheme" value={scheme} />
          <button className="btn btn-primary">{t.searchBtn}</button>
        </form>
      </div>
      <div className="card">
        <div className="chips">
          {["active", "ended", "all"].map((s) => <Link key={s} className={"chip" + (s === status ? " chip-on" : "")} href={link({ status: s })}>{t.st[s]}</Link>)}
          <span className="chip-sep" />
          {SCHEMES.map((s) => <Link key={s} className={"chip" + (s === scheme ? " chip-on" : "")} href={link({ scheme: s })}>{s === "all" ? t.allSchemes : t.schemes[s]}</Link>)}
        </div>
        <div className="chips">
          {SORT_KEYS.map((k) => <Link key={k} className={"chip" + (k === sort ? " chip-on" : "")} href={link({ sort: k })}>{t.sorts[k]}</Link>)}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>{t.colTenant}</th><th>{t.colScheme}</th><th>{t.colUnit}</th><th className="r">{t.colSqm}</th><th className="r">{t.colSales}</th><th className="r">{t.colGrowth}</th><th className="r">{t.colPsqm}</th><th className="r">{t.colRent}</th><th className="r">{t.colGap}</th><th>{t.colLease}</th></tr>
            </thead>
            <tbody>
              {rows.map(({ x, rs, sales, yoy, psqm, gap, rent }) => (
                <tr key={x.id}>
                  <td><div className="cell-name"><Avatar name={x.name} /><div><div className="list-title">{titleCase(x.name)}</div><div className="muted tiny">{titleCase(x.category ?? "")}{x.contract_type === "renewal" ? <> · <span className="tag-renewal">{t.contractRenewal}{x.contract_start ? ` ${dateLabel(x.contract_start, lang)}` : ""}</span></> : null}</div></div></div></td>
                  <td><Pill tone={rs ? "green" : x.scheme === "stepped" ? "blue" : "grey"}>{t.schemes[x.scheme]}</Pill></td>
                  <td className="muted">{x.unit ?? "–"}</td>
                  <td className="r">{x.sqm ? x.sqm.toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 0 }) : "–"}</td>
                  <td className="r">{rs ? <b title={rpFull(sales, lang)}>{rp(sales, lang)}</b> : dash}</td>
                  <td className="r">{yoy == null ? dash : yoy >= 0 ? <span className="up">+{pct(yoy, 0, lang)}</span> : <span className="down">{pct(yoy, 0, lang)}</span>}</td>
                  <td className="r">{psqm ? rp(psqm, lang) : dash}</td>
                  <td className="r" title={rent ? rpFull(rent, lang) : undefined}>{rent ? rp(rent, lang) : dash}</td>
                  <td className="r">{gap > 1e6 ? <span className="down">{rp(gap, lang)}</span> : dash}</td>
                  <td>{x.lease_end ? (x.lease_end < today && x.status === "active" ? <Pill tone="orange">{dateLabel(x.lease_end, lang)}</Pill> : dateLabel(x.lease_end, lang)) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted tiny">{t.tenantsFoot(rows.length)}</p>
      </div>
    </Shell>
  );
}
