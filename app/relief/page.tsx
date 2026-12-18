import Link from "next/link";
import Shell from "@/components/Shell";
import { Avatar, Pill } from "@/components/ui";
import { getRecommendations, getSpecialTerms, getTenants } from "@/lib/data";
import { dateLabel, rp, rpFull, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";

export const dynamic = "force-dynamic";

const TONES: Record<string, "green" | "orange" | "red" | "blue" | "grey"> = {
  rent_relief: "orange", discount: "red", service_charge: "blue", rent_free: "green", reduced_percentage: "orange", other: "grey",
};

export default async function Relief({ searchParams }: { searchParams: Promise<{ show?: string; type?: string }> }) {
  const { lang, t } = await getLang();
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
        Object.keys(TONES).indexOf(a.s.type) - Object.keys(TONES).indexOf(b.s.type) ||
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
          <h1>{t.relief}</h1>
          <p className="muted">{t.reliefSub}</p>
        </div>
      </div>

      <div className="summary">
        <div className="card stat featured">
          <div className="stat-head"><span>{t.onTermsNow}</span></div>
          <div className="stat-value">{tenantsOn}</div>
          <div className="delta">{t.ofActive(tenants.filter((x) => x.status === "active").length)}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{t.givenUp}</span></div>
          <div className="stat-value" title={rpFull(monthly, lang)}>{rp(monthly, lang)}</div>
          <div className="delta muted">{t.givenUpSub}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{t.reliefDiscounts}</span></div>
          <div className="stat-value">{current.filter((s) => s.type === "rent_relief" || s.type === "discount").length}</div>
          <div className="delta muted">{t.reliefDiscountsSub}</div>
        </div>
        <div className="card stat">
          <div className="stat-head"><span>{t.scCuts}</span></div>
          <div className="stat-value">{current.filter((s) => s.type === "service_charge").length}</div>
          <div className="delta muted">{t.scCutsSub}</div>
        </div>
      </div>

      <div className="card">
        <div className="chips">
          {["current", "upcoming", "ended", "all"].map((s) => (
            <Link key={s} className={"chip" + (s === show ? " chip-on" : "")} href={link({ show: s })}>
              {t.show[s]}
            </Link>
          ))}
          <span className="chip-sep" />
          <Link className={"chip" + (type === "all" ? " chip-on" : "")} href={link({ type: "all" })}>{t.allTypes}</Link>
          {Object.keys(TONES).map((k) => (
            <Link key={k} className={"chip" + (k === type ? " chip-on" : "")} href={link({ type: k })}>{t.types[k]}</Link>
          ))}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>{t.colTenant}</th><th>{t.colType}</th><th>{t.colWhat}</th><th>{t.colFrom}</th><th>{t.colUntil}</th><th className="r">{t.colImpact}</th><th>{t.colStatus}</th></tr>
            </thead>
            <tbody>
              {rows.map(({ s, t: tn, st }) => {
                const head = s.type !== lastType ? (lastType = s.type) : null;
                return [
                  head ? (
                    <tr key={"h" + s.type} className="type-head"><td colSpan={7}>{t.types[s.type] ?? s.type}</td></tr>
                  ) : null,
                  <tr key={s.id}>
                    <td>
                      <div className="cell-name">
                        <Avatar name={tn.name} />
                        <div><div className="list-title">{titleCase(tn.name)}</div><div className="muted tiny">{tn.unit ?? ""}</div></div>
                      </div>
                    </td>
                    <td><Pill tone={TONES[s.type] ?? "grey"}>{t.types[s.type] ?? s.type}</Pill></td>
                    <td className="wrap">{s.description}{s.notes ? <div className="muted tiny">{s.notes}</div> : null}</td>
                    <td>{dateLabel(s.start_date, lang)}</td>
                    <td>{s.end_date ? dateLabel(s.end_date, lang) : <span className="muted">{t.openEnded}</span>}</td>
                    <td className="r">{s.monthly_impact ? <span className="down" title={rpFull(s.monthly_impact, lang)}>{rp(s.monthly_impact, lang)}</span> : <span className="muted">–</span>}</td>
                    <td>{st === "current" ? <Pill tone="orange">{t.pActive}</Pill> : st === "upcoming" ? <Pill tone="blue">{t.pUpcoming}</Pill> : <Pill tone="grey">{t.pEnded}</Pill>}</td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
        <p className="muted tiny">{t.reliefFoot(rows.length)}</p>
      </div>
    </Shell>
  );
}
