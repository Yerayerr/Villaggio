import Shell from "@/components/Shell";
import Actions from "@/components/Actions";
import { Pill } from "@/components/ui";
import { getLeaseTerms, getRenewalLog, getSpecialTerms, getTenantOutlook, getTenants, getUnitHistory, getUnits, outlookFor, type RenewalLog } from "@/lib/data";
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
  const [tenants, terms, special, units, stays, snaps, log, outlook] = await Promise.all([getTenants(), getLeaseTerms(), getSpecialTerms(), getUnits(), getUnitHistory(), getSnapshots().catch(() => []), getRenewalLog(), getTenantOutlook()]);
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
    if (st && /NOT|CANCEL|TIDAK|CLOSE|TUTUP|KELUAR|TERMINAT/i.test(st.status ?? "")) closings.push({ date: tn.lease_end, name: tn.name, title: x.closesOn, detail: `${tn.unit ?? ""} · ${st.status}`, pill: x.closesOn, tone: "red", kind: "closing" });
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

  // leasing team context (Budget vs actual tenant plan): a tenant whose lease only ended on paper to change scheme is not a closing,
  // and events for tenants with a team note carry that note
  const noteOf = (name: string) => { const o = outlookFor(outlook, name); return o ? (lang === "id" ? o.rc_note_id : o.rc_note_en) : null; };
  for (let i = closings.length - 1; i >= 0; i--) {
    const c = closings[i];
    const o = outlookFor(outlook, c.name);
    if (o?.kind !== "scheme_change") continue;
    closings.splice(i, 1);
    renewals.push({ ...c, title: x.schemeChange, detail: [o.unit, noteOf(c.name)].filter(Boolean).join(" · "), pill: x.schemeChange.split(",")[0], tone: "blue", kind: "renewal" });
  }
  // the note goes on one event per tenant: its lease end row if it has one (e.g. Bonia), else its latest event
  const latest = new Map<string, Ev>();
  const rank = (e: Ev) => (e.kind === "closing" || e.kind === "ending" ? "1" : "0") + e.date;
  for (const e of [...openings, ...closings, ...increases, ...renewals]) if (e.title !== x.schemeChange && noteOf(e.name) && (!latest.has(e.name) || rank(e) > rank(latest.get(e.name)!))) latest.set(e.name, e);
  for (const e of latest.values()) e.detail = `${e.detail} · ${noteOf(e.name)}`;

  const sections = [
    { id: "openings", title: x.openings, sub: x.openingsSub, items: openings },
    { id: "closings", title: x.closings, sub: x.closingsSub, items: closings },
    { id: "increases", title: x.increases, sub: x.increasesSub, items: increases },
    { id: "renewals", title: x.renewals, sub: x.renewalsSub, items: renewals },
  ];
  const actions = buildActions({ lang, today, tenants, units, special, reminders, stays, reserved: outlook.filter((o) => o.kind === "scheme_change" && o.unit).map((o) => o.unit!) }).filter((a) => a.page === "rent");

  // renewals and terminations confirmed after the lease end date (renewal database, RENEWAL sheet)
  const L = (en: string, id: string) => (lang === "id" ? id : en);
  const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const seen = new Set<string>();
  type Late = { r: RenewalLog; conf: string | null; outcome: "renewed" | "terminated" | "open"; flag: "late" | "same" | "future" | "missing" | "holdover"; d: number | null };
  const late: Late[] = [];
  for (const r of log) {
    if (!r.end_now) continue;
    const key = [r.store, r.unit, r.end_now, r.status, r.deal_date, r.termination_date].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    const outcome = /TERMINAT/i.test(r.status ?? "") ? "terminated" : /DONE/i.test(r.status ?? "") || r.deal_date ? "renewed" : "open";
    const conf = outcome === "terminated" ? r.termination_date ?? r.deal_date : r.deal_date ?? r.termination_date;
    if (conf && conf > today) late.push({ r, conf, outcome, flag: "future", d: null });
    else if (conf && conf > r.end_now) late.push({ r, conf, outcome, flag: "late", d: days(r.end_now, conf) });
    else if (conf && conf === r.end_now) late.push({ r, conf, outcome, flag: "same", d: 0 });
    else if (!conf && r.end_now < today && outcome === "terminated") late.push({ r, conf, outcome, flag: "missing", d: null });
    else if (!conf && r.end_now < today && outcome === "open") late.push({ r, conf, outcome, flag: "holdover", d: days(r.end_now, today) });
  }
  const order = { late: 0, holdover: 1, same: 2, missing: 3, future: 4 };
  late.sort((a, b) => order[a.flag] - order[b.flag] || (b.r.end_now ?? "").localeCompare(a.r.end_now ?? ""));
  const flagPill = (f: Late["flag"]) => ({
    late: <Pill tone="red">{L("After lease end", "Setelah sewa berakhir")}</Pill>,
    holdover: <Pill tone="red">{L("Nothing confirmed yet", "Belum ada konfirmasi")}</Pill>,
    same: <Pill tone="orange">{L("On the end date", "Tepat di hari berakhir")}</Pill>,
    missing: <Pill tone="grey">{L("No letter date", "Tanpa tanggal surat")}</Pill>,
    future: <Pill tone="grey">{L("Date to check", "Tanggal perlu dicek")}</Pill>,
  })[f];
  const lateKpi = [...new Set(log.filter((r) => r.ontime_final && /LATE/i.test(r.ontime_final) && (r.deal_date ?? "") <= (r.end_now ?? "") && r.deal_date && r.deal_date >= addDays(today, -365)).map((r) => r.store))];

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

        <div className="card span-4" id="late">
          <div className="card-head">
            <div><h3>{L("Renewed or terminated after the lease end date", "Perpanjangan atau pengakhiran setelah tanggal akhir sewa")}</h3><div className="muted tiny">{L("From the renewal database: when the done deal or termination letter was distributed, against the end of the lease it covers.", "Dari database renewal: kapan surat done deal atau pengakhiran didistribusikan, dibanding akhir sewa yang dicakup.")}</div></div>
            <span className="muted small">{late.filter((l) => l.flag === "late" || l.flag === "holdover").length} {L("late", "terlambat")}</span>
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>{L("Tenant", "Tenant")}</th><th>{L("Lot", "Unit")}</th><th>{L("Lease end", "Akhir sewa")}</th><th>{L("Confirmed", "Dikonfirmasi")}</th><th className="r">{L("Days after end", "Hari setelah berakhir")}</th><th>{L("Outcome", "Hasil")}</th><th>{L("KPI verdict", "Penilaian KPI")}</th><th></th></tr></thead>
              <tbody>
                {late.map((l, i) => (
                  <tr key={i}>
                    <td><b>{titleCase(l.r.store)}</b></td>
                    <td className="muted">{l.r.unit}</td>
                    <td>{dateLabel(l.r.end_now, lang)}</td>
                    <td>{l.conf ? dateLabel(l.conf, lang) : "–"}</td>
                    <td className="r">{l.d == null ? "–" : l.flag === "holdover" ? <span className="late-days">{l.d}</span> : l.d > 0 ? <span className="late-days">+{l.d}</span> : "0"}</td>
                    <td className="muted">{l.outcome === "renewed" ? L(`Renewed${l.r.end_new ? ` to ${dateLabel(l.r.end_new, lang)}` : ""}`, `Diperpanjang${l.r.end_new ? ` sampai ${dateLabel(l.r.end_new, lang)}` : ""}`) : l.outcome === "terminated" ? L("Terminated", "Diakhiri") : (l.r.status ? titleCase(l.r.status) : "–")}</td>
                    <td className="muted tiny">{l.r.ontime_final && l.r.ontime_final !== "N/A" ? titleCase(l.r.ontime_final) : "–"}</td>
                    <td>{flagPill(l.flag)}</td>
                  </tr>
                ))}
                {!late.length && <tr><td colSpan={8} className="muted">{t.nothing}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="muted tiny">{L("\"Date to check\": the confirmation date in the renewal database is later than today, which is likely a typing error. \"No letter date\": the lease was terminated but no letter date is recorded.", "\"Tanggal perlu dicek\": tanggal konfirmasi di database renewal lebih dari hari ini, kemungkinan salah ketik. \"Tanpa tanggal surat\": sewa diakhiri tetapi tanggal suratnya tidak tercatat.")}{lateKpi.length ? L(` In the last 12 months, ${lateKpi.length} more were confirmed before the lease ended but after the KPI final deadline: ${lateKpi.map(titleCase).join(", ")}.`, ` Dalam 12 bulan terakhir, ${lateKpi.length} lainnya dikonfirmasi sebelum sewa berakhir tetapi setelah batas akhir KPI: ${lateKpi.map(titleCase).join(", ")}.`) : ""}</p>
        </div>
        <Actions title={x.recActions} sub={x.fromData} items={actions} />
      </div>
    </Shell>
  );
}
