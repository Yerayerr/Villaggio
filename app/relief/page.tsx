import Link from "next/link";
import Shell from "@/components/Shell";
import Actions from "@/components/Actions";
import { AddReliefButton, EditReliefButton, ReliefProvider } from "@/components/ReliefForm";
import { Avatar, Pill } from "@/components/ui";
import { getLeaseTerms, getSpecialTerms, getTenants, getUnitHistory, getUnits } from "@/lib/data";
import { dateLabel, monthLabel, rp, rpFull, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import { buildActions } from "@/lib/insights";
import { buildReminders } from "@/lib/reminders";
import { impactNow, jakartaToday, termActiveOn } from "@/lib/leasing";

export const dynamic = "force-dynamic";

const TONES: Record<string, "green" | "orange" | "red" | "blue" | "grey"> = {
  rent_relief: "orange", discount: "red", service_charge: "blue", rent_free: "green", reduced_percentage: "orange", other: "grey",
};
const APPLIES = ["rent", "service_charge", "both"];

export default async function Relief({ searchParams }: { searchParams: Promise<{ show?: string; on?: string }> }) {
  const { lang, t, x } = await getLang();
  const sp = await searchParams;
  const show = sp.show ?? "current";
  const on = APPLIES.includes(sp.on ?? "") ? sp.on! : "all";
  const [special, tenants, units, terms, stays] = await Promise.all([getSpecialTerms(), getTenants(), getUnits(), getLeaseTerms(), getUnitHistory()]);
  const today = jakartaToday();
  const byId = new Map(tenants.map((tn) => [tn.id, tn]));

  const state = (s: (typeof special)[number]) => {
    const tn = byId.get(s.tenant_id);
    if (tn?.status === "ended") return "ended";
    if (s.start_date && s.start_date > today) return "upcoming";
    if (s.end_date && s.end_date < today) return "ended";
    return "current";
  };
  const isRent = (s: (typeof special)[number]) => s.applies_to !== "service_charge";
  const isSc = (s: (typeof special)[number]) => s.applies_to === "service_charge" || s.applies_to === "both";

  // this month: terms in force today
  const now = special.filter((s) => termActiveOn(s, byId.get(s.tenant_id), today));
  const amt = (s: (typeof special)[number]) => impactNow(s, byId.get(s.tenant_id));
  const rentNow = now.filter(isRent).reduce((a, s) => a + (s.applies_to === "both" ? amt(s) / 2 : amt(s)), 0);
  const scNow = now.filter(isSc).reduce((a, s) => a + (s.applies_to === "both" ? amt(s) / 2 : amt(s)), 0);
  const rentTenants = new Set(now.filter(isRent).map((s) => s.tenant_id)).size;
  const scTenants = new Set(now.filter(isSc).map((s) => s.tenant_id)).size;

  const rows = special
    .map((s) => ({ s, tn: byId.get(s.tenant_id)!, st: state(s) }))
    .filter((r) => r.tn)
    .filter((r) => (show === "all" ? true : show === "current" ? r.st !== "ended" : r.st === show))
    .filter((r) => on === "all" || r.s.applies_to === on)
    .sort((a, b) => APPLIES.indexOf(a.s.applies_to) - APPLIES.indexOf(b.s.applies_to) || amt(b.s) - amt(a.s));

  const link = (o: Record<string, string>) => "/relief?" + new URLSearchParams({ show, on, ...o }).toString();
  const month = monthLabel(today, true, lang);
  const reminders = buildReminders(tenants, terms, special, today, lang);
  const actions = buildActions({ lang, today, tenants, units, special, reminders, stays }).filter((a) => a.page === "relief");
  const opts = tenants
    .map((tn) => ({ id: tn.id, name: titleCase(tn.name), scheme: t.schemes[tn.scheme], terms: tn.rent_terms ?? "", active: tn.status === "active" }))
    .sort((a, b) => a.name.localeCompare(b.name));

  let lastGroup = "";
  return (
    <Shell>
      <ReliefProvider tenants={opts} today={today} l={{ add: x.addRelief, ...x.form, applies: x.applies, types: t.types }}>
      <div className="page-head">
        <div>
          <h1>{t.relief}</h1>
          <p className="muted">{x.reliefSub}</p>
        </div>
        <div className="head-actions">
          <AddReliefButton />
        </div>
      </div>

      <div className="summary">
        <div className="card stat featured">
          <div className="stat-head"><span>{x.rentRelief}</span></div>
          <div className="stat-value" title={rpFull(rentNow, lang)}>{rp(rentNow, lang)}</div>
          <div className="delta">{x.reliefMonthSub(month)}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{x.scRelief}</span></div>
          <div className="stat-value" title={rpFull(scNow, lang)}>{rp(scNow, lang)}</div>
          <div className="delta muted">{x.reliefMonthSub(month)}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{x.rentTenants}</span><Link href={link({ on: "rent" })} className="round-btn">→</Link></div>
          <div className="stat-value">{rentTenants}</div>
          <div className="delta muted">{x.tenantsNow}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{x.scTenants}</span><Link href={link({ on: "service_charge" })} className="round-btn">→</Link></div>
          <div className="stat-value">{scTenants}</div>
          <div className="delta muted">{x.tenantsNow}</div>
        </div>
      </div>

      <div className="grid">
        <div className="card span-4">
          <div className="chips">
            {["current", "upcoming", "ended", "all"].map((s) => <Link key={s} className={"chip" + (s === show ? " chip-on" : "")} href={link({ show: s })}>{t.show[s]}</Link>)}
            <span className="chip-sep" />
            <Link className={"chip" + (on === "all" ? " chip-on" : "")} href={link({ on: "all" })}>{t.allTypes}</Link>
            {APPLIES.map((k) => <Link key={k} className={"chip" + (k === on ? " chip-on" : "")} href={link({ on: k })}>{x.applies[k]}</Link>)}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>{t.colTenant}</th><th>{t.colType}</th><th>{x.colScheme}</th><th>{x.colRelief}</th><th>{t.colFrom}</th><th>{t.colUntil}</th><th className="r">{t.colImpact}</th><th>{t.colStatus}</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map(({ s, tn, st }) => {
                  const head = s.applies_to !== lastGroup ? (lastGroup = s.applies_to) : null;
                  const v = amt(s);
                  return [
                    head ? <tr key={"h" + head} className="type-head"><td colSpan={9}>{x.applies[head]}</td></tr> : null,
                    <tr key={s.id}>
                      <td><div className="cell-name"><Avatar name={tn.name} /><div><div className="list-title">{titleCase(tn.name)}</div><div className="muted tiny">{tn.unit ?? ""}</div></div></div></td>
                      <td><Pill tone={TONES[s.type] ?? "grey"}>{t.types[s.type] ?? s.type}</Pill></td>
                      <td className="wrap small">{s.scheme_details ?? <>{t.schemes[tn.scheme]}{tn.rent_terms ? <div className="muted tiny">{tn.rent_terms}</div> : null}</>}</td>
                      <td className="wrap">{s.description}{s.notes ? <div className="muted tiny">{s.notes}</div> : null}{s.source === "relief document" ? <div className="tiny tag-renewal">{x.addRelief}</div> : null}</td>
                      <td>{dateLabel(s.start_date, lang)}</td>
                      <td>{s.end_date ? dateLabel(s.end_date, lang) : <span className="muted">{t.openEnded}</span>}</td>
                      <td className="r">{v ? <span className="down" title={rpFull(v, lang)}>{rp(v, lang)}</span> : <span className="muted">–</span>}</td>
                      <td>{st === "current" ? <Pill tone="orange">{t.pActive}</Pill> : st === "upcoming" ? <Pill tone="blue">{t.pUpcoming}</Pill> : <Pill tone="grey">{t.pEnded}</Pill>}</td>
                      <td className="r"><EditReliefButton term={{ id: s.id, tenant_id: s.tenant_id, applies_to: s.applies_to, type: s.type, scheme_details: s.scheme_details, description: s.description, monthly_impact: s.monthly_impact, start_date: s.start_date, end_date: s.end_date }} /></td>
                    </tr>,
                  ];
                })}
                {!rows.length && <tr><td colSpan={9} className="muted">{t.nothing}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="muted tiny">{t.reliefFoot(rows.length)}</p>
        </div>
        <Actions title={x.recActions} sub={x.fromData} items={actions} />
      </div>
      </ReliefProvider>
    </Shell>
  );
}
