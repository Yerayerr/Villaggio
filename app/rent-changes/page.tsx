import Shell from "@/components/Shell";
import Actions from "@/components/Actions";
import { Pill } from "@/components/ui";
import { getLeaseTerms, getSpecialTerms, getTenants, getUnitHistory, getUnits } from "@/lib/data";
import { getSnapshotRenewals, getSnapshots, type RenewalRow } from "@/lib/changes";
import { dateLabel, monthShort, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import { buildActions } from "@/lib/insights";
import { buildReminders } from "@/lib/reminders";
import { addDays, jakartaToday } from "@/lib/leasing";

export const dynamic = "force-dynamic";

type Ev = { date: string; name: string; title: string; detail: string; pill: string; tone: "green" | "orange" | "red" | "blue" | "grey"; kind: string };

export default async function RentChanges() {
  const { lang, t, x } = await getLang();
  const today = jakartaToday();
  const [tenants, terms, special, units, stays, snaps] = await Promise.all([getTenants(), getLeaseTerms(), getSpecialTerms(), getUnits(), getUnitHistory(), getSnapshots().catch(() => [])]);
  const reminders = buildReminders(tenants, terms, special, today, lang, 60, 183);
  const renewalsDb: RenewalRow[] = snaps.length ? await getSnapshotRenewals(snaps[0].id).catch(() => []) : [];
  const statusOf = (name: string, unit: string | null) => {
    const n = name.toUpperCase();
    const r = renewalsDb.filter((r) => r.sheet === "renewal" && (r.store === n || n.startsWith(r.store) || r.store.startsWith(n) || (!!unit && r.unit === unit)));
    return r.at(-1) ?? null;
  };
  const vacantLots = new Set(units.filter((u) => u.status !== "occupied").map((u) => u.unit));

  const openings: Ev[] = reminders.filter((r) => r.kind === "opening").map((r) => ({ date: r.date, name: r.tenant.name, title: r.title, detail: r.detail, pill: t.pillOpening, tone: "blue", kind: "opening" }));

  // closings: stores whose last stay ended in the last 60 days, and leases ending soon that the renewal database marks as not renewing
  const lastStay = new Map<string, (typeof stays)[number]>();
  for (const s of stays) if (!lastStay.get(s.store) || s.start_date > lastStay.get(s.store)!.start_date) lastStay.set(s.store, s);
  const closings: Ev[] = [...lastStay.values()]
    .filter((s) => s.end_date && s.end_date >= addDays(today, -60) && s.end_date < today)
    .map((s) => ({ date: s.end_date!, name: s.store, title: x.closed, detail: `${s.unit} · ${s.sqm.toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 0 })} m²${vacantLots.has(s.unit) ? ` · ${x.vacantNow}` : ""}`, pill: x.closed, tone: "red", kind: "closing" }));
  const active = tenants.filter((tn) => tn.status === "active");
  for (const tn of active) {
    if (!tn.lease_end || tn.lease_end < today || tn.lease_end > addDays(today, 92)) continue;
    const st = statusOf(tn.name, tn.unit);
    if (st && /NOT|CANCEL|TIDAK|CLOSE|TUTUP|KELUAR/i.test(st.status ?? "")) closings.push({ date: tn.lease_end, name: tn.name, title: x.closesOn, detail: `${tn.unit ?? ""} · ${st.status}`, pill: x.closesOn, tone: "red", kind: "closing" });
  }

  const increases: Ev[] = reminders
    .filter((r) => ["rent_up", "pct_up", "rent_down", "pct_down", "relief_ends"].includes(r.kind))
    .map((r) => ({ date: r.date, name: r.tenant.name, title: r.title, detail: r.detail, pill: r.kind.endsWith("_up") ? t.pillIncrease : r.kind === "relief_ends" ? t.pillRelief : t.pillDecrease, tone: r.kind.endsWith("_up") ? "green" : r.kind === "relief_ends" ? "grey" : "orange", kind: r.kind }));

  const renewals: Ev[] = reminders.filter((r) => r.kind === "renewal").map((r) => ({ date: r.date, name: r.tenant.name, title: r.title, detail: r.detail, pill: t.pillRenewal, tone: "blue", kind: "renewal" }));
  for (const tn of active) {
    if (!tn.lease_end || tn.lease_end < today || tn.lease_end > addDays(today, 92)) continue;
    if (closings.some((c) => c.name === tn.name)) continue;
    const st = statusOf(tn.name, tn.unit);
    renewals.push({ date: tn.lease_end, name: tn.name, title: x.closesOn, detail: [tn.unit, t.schemes[tn.scheme], st ? `${x.renewalStatus}: ${st.status ?? "–"}${st.end_new ? ` → ${dateLabel(st.end_new, lang)}` : ""}` : x.noRenewalRecord].filter(Boolean).join(" · "), pill: x.closesOn, tone: st ? "blue" : "orange", kind: "ending" });
  }

  const sections = [
    { id: "openings", title: x.openings, sub: x.openingsSub, items: openings },
    { id: "closings", title: x.closings, sub: x.closingsSub, items: closings },
    { id: "increases", title: x.increases, sub: x.increasesSub, items: increases },
    { id: "renewals", title: x.renewals, sub: x.renewalsSub, items: renewals },
  ];
  const actions = buildActions({ lang, today, tenants, units, special, reminders, stays }).filter((a) => a.page === "rent");

  return (
    <Shell>
      <div className="page-head">
        <div>
          <h1>{t.rentChanges}</h1>
          <p className="muted">{x.rcSub}</p>
        </div>
      </div>
      <div className="summary">
        {sections.map((s, i) => (
          <a key={s.id} href={`#${s.id}`} className={"card stat" + (i === 0 ? " featured" : "")}>
            <div className="stat-head"><span>{s.title}</span></div>
            <div className="stat-value">{s.items.filter((e) => e.date >= today).length}</div>
            <div className={"delta" + (i ? " muted" : "")}>{s.sub}</div>
          </a>
        ))}
      </div>
      <div className="grid">
        {sections.map((s) => (
          <div key={s.id} id={s.id} className="card span-2">
            <div className="card-head"><h3>{s.title}</h3><span className="muted small">{s.sub}</span></div>
            <ul className="actions">
              {s.items.sort((a, b) => a.date.localeCompare(b.date)).map((e, i) => (
                <li key={i} className={e.date < today ? "past" : ""}>
                  <div className={"date-chip k-" + e.kind}><b>{Number(e.date.slice(8, 10))}</b><span>{monthShort(e.date, lang)} {e.date.slice(2, 4)}</span></div>
                  <div className="grow">
                    <div className="list-title">{titleCase(e.name)} <span className="muted tiny">· {e.title}</span></div>
                    <div className="muted tiny">{e.detail}</div>
                  </div>
                  <Pill tone={e.tone}>{e.pill}</Pill>
                </li>
              ))}
              {!s.items.length && <li className="muted">{t.nothing}</li>}
            </ul>
          </div>
        ))}
        <Actions title={x.recActions} sub={x.fromData} items={actions} />
      </div>
    </Shell>
  );
}
