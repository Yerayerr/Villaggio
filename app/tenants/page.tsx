import Link from "next/link";
import Shell from "@/components/Shell";
import { Avatar, Pill } from "@/components/ui";
import { getMonthlyKpis, getRecommendations, getTenantMonths, getTenants } from "@/lib/data";
import { dateLabel, monthLabel, pct, rp, shiftMonth, titleCase } from "@/lib/format";

export const dynamic = "force-dynamic";

const SORTS: Record<string, string> = { sales: "Sales (12 mo)", yoy: "Growth", psqm: "Sales / sqm", lease: "Lease end", gap: "Revenue gap", name: "Name" };

export default async function Tenants({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string; status?: string }> }) {
  const sp = await searchParams;
  const sort = SORTS[sp.sort ?? ""] ? sp.sort! : "sales";
  const status = sp.status ?? "active";
  const q = (sp.q ?? "").trim().toLowerCase();

  const [kpis, tenants, recs] = await Promise.all([getMonthlyKpis(), getTenants(), getRecommendations()]);
  const latest = kpis.filter((k) => k.sales > 0).at(-1)!.month;
  const from = shiftMonth(latest, -23);
  const tm = await getTenantMonths(from, latest);
  const cut = shiftMonth(latest, -11);

  const rows = tenants
    .filter((t) => (status === "all" ? true : t.status === status))
    .filter((t) => !q || t.name.toLowerCase().includes(q) || (t.category ?? "").includes(q) || (t.unit ?? "").toLowerCase().includes(q))
    .map((t) => {
      const mine = tm.filter((r) => r.tenant_id === t.id);
      const l12 = mine.filter((r) => r.month >= cut);
      const p12 = mine.filter((r) => r.month < cut);
      const sales = l12.reduce((a, r) => a + (r.sales ?? 0), 0);
      const prev = p12.reduce((a, r) => a + (r.sales ?? 0), 0);
      const booked = l12.reduce((a, r) => a + (r.booked ?? 0), 0);
      const owed = l12.reduce((a, r) => a + (r.owed ?? 0), 0);
      const months = l12.filter((r) => (r.sales ?? 0) > 0).length;
      return { t, sales, yoy: prev && months === 12 ? sales / prev - 1 : null, psqm: t.sqm && months ? sales / months / t.sqm : null, gap: owed - booked, booked, owed };
    });

  const cmp: Record<string, (a: any, b: any) => number> = {
    sales: (a, b) => b.sales - a.sales,
    yoy: (a, b) => (b.yoy ?? -9) - (a.yoy ?? -9),
    psqm: (a, b) => (b.psqm ?? 0) - (a.psqm ?? 0),
    lease: (a, b) => (a.t.lease_end ?? "9999").localeCompare(b.t.lease_end ?? "9999"),
    gap: (a, b) => b.gap - a.gap,
    name: (a, b) => a.t.name.localeCompare(b.t.name),
  };
  rows.sort(cmp[sort]);
  const link = (o: Record<string, string>) => "/tenants?" + new URLSearchParams({ ...(q ? { q } : {}), sort, status, ...o }).toString();

  return (
    <Shell openActions={recs.filter((r) => r.status !== "done").length}>
      <div className="page-head">
        <div>
          <h1>Tenants</h1>
          <p className="muted">Last 12 months to {monthLabel(latest, true)}, compared with the 12 months before.</p>
        </div>
        <form className="head-actions" action="/tenants">
          <input className="btn btn-outline input" name="q" defaultValue={sp.q ?? ""} placeholder="Name, category or unit" />
          <input type="hidden" name="sort" value={sort} />
          <input type="hidden" name="status" value={status} />
          <button className="btn btn-primary">Search</button>
        </form>
      </div>
      <div className="card">
        <div className="chips">
          {["active", "ended", "all"].map((s) => <Link key={s} className={"chip" + (s === status ? " chip-on" : "")} href={link({ status: s })}>{titleCase(s)}</Link>)}
          <span className="chip-sep" />
          {Object.entries(SORTS).map(([k, v]) => <Link key={k} className={"chip" + (k === sort ? " chip-on" : "")} href={link({ sort: k })}>{v}</Link>)}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Tenant</th><th>Unit</th><th className="r">Sqm</th><th className="r">Sales (12 mo)</th><th className="r">Growth</th><th className="r">Sales / sqm / mo</th><th className="r">Booked</th><th className="r">Gap</th><th>Lease end</th></tr>
            </thead>
            <tbody>
              {rows.map(({ t, sales, yoy, psqm, gap, booked }) => (
                <tr key={t.id}>
                  <td><div className="cell-name"><Avatar name={t.name} /><div><div className="list-title">{titleCase(t.name)}</div><div className="muted tiny">{titleCase(t.category ?? "")}</div></div></div></td>
                  <td className="muted">{t.unit ?? "–"}</td>
                  <td className="r">{t.sqm ? t.sqm.toFixed(0) : "–"}</td>
                  <td className="r"><b>{rp(sales)}</b></td>
                  <td className="r">{yoy == null ? <span className="muted">–</span> : yoy >= 0 ? <span className="up">+{pct(yoy, 0)}</span> : <span className="down">{pct(yoy, 0)}</span>}</td>
                  <td className="r">{psqm ? rp(psqm) : "–"}</td>
                  <td className="r">{rp(booked)}</td>
                  <td className="r">{gap > 1e6 ? <span className="down">{rp(gap)}</span> : <span className="muted">–</span>}</td>
                  <td>{t.lease_end ? (t.lease_end < new Date().toISOString().slice(0, 10) && t.status === "active" ? <Pill tone="orange">{dateLabel(t.lease_end)}</Pill> : dateLabel(t.lease_end)) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted tiny">{rows.length} tenants. Growth only shows for tenants trading all of the last 12 months. Orange lease dates have passed without a renewal recorded.</p>
      </div>
    </Shell>
  );
}
