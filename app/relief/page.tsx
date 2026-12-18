import Link from "next/link";
import Shell from "@/components/Shell";
import { Avatar, Pill } from "@/components/ui";
import { getRecommendations, getSpecialTerms, getTenants } from "@/lib/data";
import { dateLabel, rp, titleCase } from "@/lib/format";

export const dynamic = "force-dynamic";

const TYPES: Record<string, { label: string; tone: "green" | "orange" | "red" | "blue" | "grey" }> = {
  rent_relief: { label: "Rent relief", tone: "orange" },
  discount: { label: "Rent discount", tone: "red" },
  service_charge: { label: "Service charge", tone: "blue" },
  rent_free: { label: "Rent-free period", tone: "green" },
  reduced_percentage: { label: "Reduced % share", tone: "orange" },
  other: { label: "Other", tone: "grey" },
};

export default async function Relief({ searchParams }: { searchParams: Promise<{ show?: string; type?: string }> }) {
  const sp = await searchParams;
  const show = sp.show ?? "current";
  const type = sp.type ?? "all";
  const [special, tenants, recs] = await Promise.all([getSpecialTerms(), getTenants(), getRecommendations()]);
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const byId = new Map(tenants.map((t) => [t.id, t]));

  const state = (s: (typeof special)[number]) => {
    const t = byId.get(s.tenant_id);
    if (t?.status === "ended") return "ended";
    if (s.start_date && s.start_date > today) return "upcoming";
    if (s.end_date && s.end_date < today) return "ended";
    return "current";
  };
  const rows = special
    .map((s) => ({ s, t: byId.get(s.tenant_id)!, st: state(s) }))
    .filter((r) => (show === "all" ? true : show === "current" ? r.st !== "ended" : r.st === show))
    .filter((r) => type === "all" || r.s.type === type)
    .sort(
      (a, b) =>
        Object.keys(TYPES).indexOf(a.s.type) - Object.keys(TYPES).indexOf(b.s.type) ||
        (b.s.monthly_impact ?? 0) - (a.s.monthly_impact ?? 0),
    );

  const current = special.filter((s) => state(s) === "current");
  const monthly = current.reduce((a, s) => a + (s.monthly_impact ?? 0), 0);
  const tenantsOn = new Set(current.map((s) => s.tenant_id)).size;
  const link = (o: Record<string, string>) => "/relief?" + new URLSearchParams({ show, type, ...o }).toString();

  let lastType = "";
  return (
    <Shell openActions={recs.filter((r) => r.status !== "done").length}>
      <div className="page-head">
        <div>
          <h1>Relief &amp; special terms</h1>
          <p className="muted">Rent relief, discounts, service charge cuts, rent-free periods and other special treatment, per tenant.</p>
        </div>
      </div>

      <div className="summary">
        <div className="card stat featured">
          <div className="stat-head"><span>Tenants on special terms now</span></div>
          <div className="stat-value">{tenantsOn}</div>
          <div className="delta">of {tenants.filter((t) => t.status === "active").length} active tenants</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>Revenue given up / month</span></div>
          <div className="stat-value">{rp(monthly)}</div>
          <div className="delta muted">Owed per lease minus booked, latest month</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>Rent relief &amp; discounts</span></div>
          <div className="stat-value">{current.filter((s) => s.type === "rent_relief" || s.type === "discount").length}</div>
          <div className="delta muted">tenants paying below their lease</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>Service charge cuts</span></div>
          <div className="stat-value">{current.filter((s) => s.type === "service_charge").length}</div>
          <div className="delta muted">reduced or waived service charge</div>
        </div>
      </div>

      <div className="card">
        <div className="chips">
          {["current", "upcoming", "ended", "all"].map((s) => (
            <Link key={s} className={"chip" + (s === show ? " chip-on" : "")} href={link({ show: s })}>
              {s === "current" ? "Current & upcoming" : titleCase(s)}
            </Link>
          ))}
          <span className="chip-sep" />
          <Link className={"chip" + (type === "all" ? " chip-on" : "")} href={link({ type: "all" })}>All types</Link>
          {Object.entries(TYPES).map(([k, v]) => (
            <Link key={k} className={"chip" + (k === type ? " chip-on" : "")} href={link({ type: k })}>{v.label}</Link>
          ))}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Tenant</th><th>Type</th><th>What was given</th><th>From</th><th>Until</th><th className="r">Monthly impact</th><th>Status</th></tr>
            </thead>
            <tbody>
              {rows.map(({ s, t, st }) => {
                const head = s.type !== lastType ? (lastType = s.type) : null;
                return [
                  head ? (
                    <tr key={"h" + s.type} className="type-head"><td colSpan={7}>{TYPES[s.type]?.label ?? s.type}</td></tr>
                  ) : null,
                  <tr key={s.id}>
                    <td>
                      <div className="cell-name">
                        <Avatar name={t.name} />
                        <div><div className="list-title">{titleCase(t.name)}</div><div className="muted tiny">{t.unit ?? ""}</div></div>
                      </div>
                    </td>
                    <td><Pill tone={TYPES[s.type]?.tone ?? "grey"}>{TYPES[s.type]?.label ?? s.type}</Pill></td>
                    <td className="wrap">{s.description}{s.notes ? <div className="muted tiny">{s.notes}</div> : null}</td>
                    <td>{dateLabel(s.start_date)}</td>
                    <td>{s.end_date ? dateLabel(s.end_date) : <span className="muted">Open-ended</span>}</td>
                    <td className="r">{s.monthly_impact ? <span className="down">{rp(s.monthly_impact)}</span> : <span className="muted">–</span>}</td>
                    <td>{st === "current" ? <Pill tone="orange">Active</Pill> : st === "upcoming" ? <Pill tone="blue">Upcoming</Pill> : <Pill tone="grey">Ended</Pill>}</td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
        <p className="muted tiny">
          {rows.length} entries. Entries from revenue data are months where booked revenue sits below what the lease asks for; the rest come
          from the lease schedules in the revenue sharing workbook. Add or edit entries in the special_terms table in Supabase.
        </p>
      </div>
    </Shell>
  );
}
