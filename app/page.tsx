import Link from "next/link";
import Shell from "@/components/Shell";
import MonthPicker from "@/components/MonthPicker";
import Actions from "@/components/Actions";
import { Avatar, Pill, StatCard } from "@/components/ui";
import { IconCalendar } from "@/components/Icons";
import { getLeaseTerms, getMonthlyKpis, getRecommendations, getSpecialTerms, getTenantMonths, getTenants, getUnitHistory, getUnits, getTenantOutlook } from "@/lib/data";
import { buildReminders, type Reminder } from "@/lib/reminders";
import { buildActions } from "@/lib/insights";
import { THEME_COLORS, addDays, groupStats, jakartaToday, leasingKpis, mixBy } from "@/lib/leasing";
import { isConfigured } from "@/lib/supabase";
import { dateLabel, monthLabel, pct, rp, rpFull, shiftMonth, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import { diff, getSnapshotRenewals, getSnapshotStores, getSnapshots } from "@/lib/changes";

export const dynamic = "force-dynamic";

const MIX_COLORS: Record<string, string> = { revenue_sharing: "#1f6b45", stepped: "#4fa774", flat: "#9fd3b5", flat_short: "#d6eadd" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { lang, t, x } = await getLang();
  if (!isConfigured) return <Shell><div className="card">{t.setup}</div></Shell>;
  const sp = await searchParams;
  const [kpisAll, tenants, recs, terms, special, units, stays, snaps] = await Promise.all([
    getMonthlyKpis(), getTenants(), getRecommendations(), getLeaseTerms(), getSpecialTerms(), getUnits(), getUnitHistory(), getSnapshots().catch(() => []),
  ]);
  const today = jakartaToday();
  const reminders = buildReminders(tenants, terms, special, today, lang);
  const k = leasingKpis(units);
  const sqm = (v: number) => v.toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 0 });

  // top performing tenants for the chosen month (revenue sharing sales)
  const kpis = kpisAll.filter((r) => r.sales > 0);
  const latest = kpis[kpis.length - 1]?.month;
  const wanted = sp.month ? `${sp.month}-01` : latest;
  const selected = kpis.find((r) => r.month === wanted)?.month ?? latest;
  const tm = await getTenantMonths(shiftMonth(selected, -12), selected);
  const curRows = tm.filter((r) => r.month === selected && (r.sales ?? 0) > 0);
  const lyMap = new Map(tm.filter((r) => r.month === shiftMonth(selected, -12)).map((r) => [r.tenant_id, r.sales ?? 0]));
  const top = [...curRows].sort((a, b) => (b.sales ?? 0) - (a.sales ?? 0)).slice(0, 5);
  const tenantById = new Map(tenants.map((tn) => [tn.id, tn]));
  const ml = (iso: string) => monthLabel(iso, true, lang);
  const monthOptions = [...kpis].reverse().map((r) => ({ value: r.month, label: ml(r.month) }));

  // mixes
  const schemeMix = mixBy(units, (u) => u.scheme);
  const themeMix = mixBy(units, (u) => u.theme);
  const groups = groupStats(units);
  const storesTotal = schemeMix.reduce((a, m) => a + m.n, 0);

  // reminders: events (openings, rent steps, relief ends) and lease expiries
  const events = reminders.filter((r) => r.date >= today).slice(0, 4);
  const nextEvent: Reminder | undefined = events[0];
  const expiring = tenants
    .filter((tn) => tn.status === "active" && tn.lease_end && tn.lease_end >= today && tn.lease_end <= addDays(today, 183))
    .sort((a, b) => a.lease_end!.localeCompare(b.lease_end!));

  const actions = buildActions({ lang, today, tenants, units, special, reminders, stays, reserved: (await getTenantOutlook()).filter((o) => o.kind === "scheme_change" && o.unit).map((o) => o.unit!) });
  const openRecs = recs.filter((r) => r.status !== "done" && (r.page ?? "dashboard") === "dashboard");

  // changes between the last two weekly uploads
  let weekly: { n: number; added: number; removed: number; renewed: number; date: string | null } | null = null;
  if (snaps.length >= 2) {
    const [ps, cs, pr, cr] = await Promise.all([getSnapshotStores(snaps[1].id), getSnapshotStores(snaps[0].id), getSnapshotRenewals(snaps[1].id), getSnapshotRenewals(snaps[0].id)]);
    const ch = diff(ps, cs, pr, cr);
    weekly = { n: ch.length, added: ch.filter((c) => c.kind === "added").length, removed: ch.filter((c) => c.kind === "removed").length, renewed: ch.filter((c) => c.kind === "renewed" || c.kind === "renewal_status").length, date: snaps[0].report_date };
  }
  const dt = { up: t.up, down: t.down, vs: t.vs, noCompare: t.noCompare };

  return (
    <Shell>
      <div className="page-head">
        <div>
          <h1>{t.dashboard}</h1>
          <p className="muted">{x.dashSub(snaps[0]?.report_date ? dateLabel(snaps[0].report_date, lang) : null)}</p>
        </div>
        <div className="head-actions">
          <Link href="/upload" className="btn btn-outline">{t.upload}</Link>
          <Link href="/tenants" className="btn btn-primary">{t.allTenants}</Link>
        </div>
      </div>

      {weekly && (
        <Link href="/changes" className="week-banner">
          <b>{t.sinceLast}{weekly.date ? ` (${dateLabel(weekly.date, lang)})` : ""}:</b> {t.changesCount(weekly.n)} · +{weekly.added} {t.ch.added.toLowerCase()} · {weekly.removed} {t.ch.removed.toLowerCase()} · {weekly.renewed} {t.ch.renewed.toLowerCase()}
          <span className="week-link">{t.seeAll} →</span>
        </Link>
      )}

      <div className="kpi6">
        <StatCard featured title={x.nla} value={`${sqm(k.nla)} m²`} sub={x.nlaSub(k.lots)} href="/trends#layout" t={dt} />
        <StatCard title={x.occRate} value={pct(k.occupancy, 1, lang)} sub={x.occSub(sqm(k.let), sqm(k.nla))} href="/trends#occupancy" t={dt} />
        <StatCard title={x.totalRent} value={rp(k.rent, lang)} full={rpFull(k.rent, lang)} sub={x.totalRentSub(k.stores)} href="/tenants?sort=rent" t={dt} />
        <StatCard title={x.avgRent} value={`${rp(k.avgRent, lang)}`} full={rpFull(k.avgRent, lang)} sub={x.avgSub(rp(k.avgRentNla, lang))} href="/tenants?sort=rent" t={dt} />
        <StatCard title={x.totalSc} value={rp(k.sc, lang)} full={rpFull(k.sc, lang)} sub={x.totalScSub} href="/relief" t={dt} />
        <StatCard title={x.avgSc} value={rp(k.avgSc, lang)} full={rpFull(k.avgSc, lang)} sub={x.avgSub(rp(k.avgScNla, lang))} href="/relief" t={dt} />
      </div>

      <div className="grid">
        <div className="card">
          <div className="card-head"><h3>{x.schemeMix}</h3><Link href="/tenants" className="btn btn-outline btn-sm">{t.all}</Link></div>
          <div className="mix-total"><b>{storesTotal}</b> <span className="muted small">{x.stores}</span></div>
          <div className="mix-bar">
            {schemeMix.map((m) => <span key={m.k} style={{ width: `${m.share * 100}%`, background: MIX_COLORS[m.k] ?? "#ccc" }} title={`${t.schemes[m.k] ?? m.k}: ${pct(m.share, 0, lang)} ${x.ofLet}`} />)}
          </div>
          <ul className="mix-list">
            {schemeMix.map((m) => (
              <li key={m.k}>
                <Link href={`/tenants?scheme=${m.k}`}><span className="dot" style={{ background: MIX_COLORS[m.k] ?? "#ccc" }} />{t.schemes[m.k] ?? m.k}</Link>
                <span><b>{m.n}</b> <span className="muted tiny">· {pct(m.share, 0, lang)}</span></span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <div className="card-head"><h3>{x.themeMix}</h3><Link href="/tenants" className="btn btn-outline btn-sm">{t.all}</Link></div>
          <div className="mix-total"><b>{pct(themeMix.find((m) => m.k === "FOOD & BEVERAGE")?.share ?? 0, 0, lang)}</b> <span className="muted small">F&amp;B {x.ofLet}</span></div>
          <div className="mix-bar">
            {themeMix.map((m) => <span key={m.k} style={{ width: `${m.share * 100}%`, background: THEME_COLORS[m.k] ?? "#ccc" }} title={`${x.themes[m.k] ?? m.k}: ${pct(m.share, 0, lang)}`} />)}
          </div>
          <ul className="mix-list">
            {themeMix.map((m) => (
              <li key={m.k}>
                <Link href={`/tenants?theme=${encodeURIComponent(m.k)}`}><span className="dot" style={{ background: THEME_COLORS[m.k] ?? "#ccc" }} />{x.themes[m.k] ?? titleCase(m.k)}</Link>
                <span><b>{m.n}</b> <span className="muted tiny">· {pct(m.share, 0, lang)}</span></span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card span-2">
          <div className="card-head"><h3>{x.groups}</h3><span className="muted small">{x.groupsSub}</span></div>
          <div className="groups">
            {groups.map((g) => (
              <Link key={g.group} href={`/tenants?group=${encodeURIComponent(g.group)}&slice=all`} className={"group" + (g.n ? "" : " empty")}>
                <div className="group-name">{g.group}</div>
                <div className="group-n"><b>{g.n}</b> <span className="muted tiny">{x.stores}</span></div>
                <div className="muted tiny">{g.n ? `${sqm(g.sqm)} m² · ${pct(g.nlaShare, 1, lang)} ${x.nlaShare}` : x.noStores}</div>
                <div className="group-bar"><span style={{ width: `${Math.min(100, g.nlaShare * 100 * 3)}%` }} /></div>
              </Link>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>{x.eventReminder}</h3><span className="muted small">{t.upcoming(reminders.filter((r) => r.date >= today).length)}</span></div>
          {nextEvent ? (
            <>
              <div className="reminder-title">{titleCase(nextEvent.tenant.name)}: {nextEvent.title.toLowerCase()}</div>
              <div className="muted small">{dateLabel(nextEvent.date, lang)} · {nextEvent.detail}</div>
              <ul className="list compact">
                {events.slice(1).map((r, i) => <li key={i}><span className="muted tiny">{dateLabel(r.date, lang)}</span> <b className="small">{titleCase(r.tenant.name)}</b> <span className="muted tiny">{r.title.toLowerCase()}</span></li>)}
              </ul>
              <Link href="/rent-changes" className="btn btn-primary btn-block"><IconCalendar size={16} /> {t.allRentChanges}</Link>
            </>
          ) : <div className="muted">{t.noReminders}</div>}
        </div>

        <div className="card">
          <div className="card-head"><h3>{x.leaseExpiry}</h3><Link href="/tenants?slice=ending" className="btn btn-outline btn-sm">{t.all}</Link></div>
          <div className="muted tiny" style={{ marginTop: -8, marginBottom: 8 }}>{x.leaseExpirySub} · {expiring.length}</div>
          <ul className="list">
            {expiring.slice(0, 5).map((tn) => (
              <li key={tn.id}>
                <span className={"cat-dot cat-" + (tn.category ?? "other").replace(/[^a-z]/g, "")} />
                <div>
                  <div className="list-title">{titleCase(tn.name)}</div>
                  <div className="muted tiny">{t.ends} {dateLabel(tn.lease_end, lang)} · {t.schemes[tn.scheme]}</div>
                </div>
              </li>
            ))}
            {!expiring.length && <li className="muted">{t.nothing}</li>}
          </ul>
        </div>

        <div className="card span-2">
          <div className="card-head">
            <div><h3>{x.topPerf}</h3><div className="muted tiny">{x.topPerfSub(ml(selected))}</div></div>
            <MonthPicker months={monthOptions} value={selected} />
          </div>
          <ul className="people">
            {top.map((r) => {
              const tn = tenantById.get(r.tenant_id);
              const prev = lyMap.get(r.tenant_id) ?? 0;
              const y = prev ? (r.sales ?? 0) / prev - 1 : null;
              return (
                <li key={r.tenant_id}>
                  <Avatar name={r.name} />
                  <div className="grow">
                    <div className="list-title">{titleCase(r.name)}</div>
                    <div className="muted tiny">{x.themes[tn?.theme ?? ""] ?? titleCase(tn?.category ?? "")} · <b>{rp(r.sales, lang)}</b> {t.sales}{tn?.sqm ? ` · ${rp((r.sales ?? 0) / tn.sqm, lang)} ${t.perSqm}` : ""}</div>
                  </div>
                  {y == null ? <Pill tone="blue">{t.newTenant}</Pill> : y >= 0.05 ? <Pill tone="green">+{pct(y, 0, lang)} {t.yoy}</Pill> : y <= -0.05 ? <Pill tone="orange">{pct(y, 0, lang)} {t.yoy}</Pill> : <Pill tone="grey">{t.stable}</Pill>}
                </li>
              );
            })}
          </ul>
        </div>

        <Actions title={x.recActions} sub={x.fromData} items={actions.slice(0, 6)} />

        {openRecs.length > 0 && (
          <div className="card span-4">
            <div className="card-head"><h3>{x.savedActions}</h3><span className="muted small">{openRecs.length} {t.open}</span></div>
            <ul className="actions">
              {openRecs.map((r) => (
                <li key={r.id}>
                  <div className="rank">{r.rank}</div>
                  <div className="grow">
                    <div className="list-title">{r.title}</div>
                    <div className="muted tiny">{r.detail}</div>
                    <div className="tiny action-meta">{r.owner} · {t.due} {dateLabel(r.due_date, lang)}</div>
                  </div>
                  {r.status === "in_progress" ? <Pill tone="orange">{t.statusProgress}</Pill> : <Pill tone="grey">{t.statusOpen}</Pill>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Shell>
  );
}
