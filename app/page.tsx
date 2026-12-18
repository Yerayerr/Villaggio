import Link from "next/link";
import Shell from "@/components/Shell";
import MonthPicker from "@/components/MonthPicker";
import TrendChart from "@/components/TrendChart";
import { Avatar, Pill, StatCard } from "@/components/ui";
import { IconCalendar } from "@/components/Icons";
import { getLeaseTerms, getMonthlyKpis, getRecommendations, getSpecialTerms, getTenantMonths, getTenants } from "@/lib/data";
import { buildReminders, type Reminder } from "@/lib/reminders";
import { isConfigured } from "@/lib/supabase";
import { change, dateLabel, monthLabel, monthShort, pct, rp, rpFull, shiftMonth, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import { diff, getSnapshotRenewals, getSnapshotStores, getSnapshots } from "@/lib/changes";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { lang, t } = await getLang();
  if (!isConfigured) {
    return <Shell><div className="card">{t.setup}</div></Shell>;
  }
  const sp = await searchParams;
  const [kpisAll, tenants, recs, terms, special] = await Promise.all([getMonthlyKpis(), getTenants(), getRecommendations(), getLeaseTerms(), getSpecialTerms()]);
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // Jakarta date
  const reminders = buildReminders(tenants, terms, special, today, lang);
  const nextReminder: Reminder | undefined = reminders.find((r) => r.date >= today) ?? reminders.at(-1);
  const kpis = kpisAll.filter((k) => k.sales > 0);
  const latest = kpis[kpis.length - 1]?.month;
  const wanted = sp.month ? `${sp.month}-01` : latest;
  const selected = kpis.find((k) => k.month === wanted)?.month ?? latest;
  const idx = kpis.findIndex((k) => k.month === selected);
  const cur = kpis[idx];
  const ly = kpisAll.find((k) => k.month === shiftMonth(selected, -12));
  
  const tm = await getTenantMonths(shiftMonth(selected, -12), selected);
  const curRows = tm.filter((r) => r.month === selected && (r.sales ?? 0) > 0);
  const lyMap = new Map(tm.filter((r) => r.month === shiftMonth(selected, -12)).map((r) => [r.tenant_id, r.sales ?? 0]));

  // Pill bar chart: last 7 months ending at selected month
  const bars = kpis.slice(Math.max(0, idx - 6), idx + 1);
  const barMax = Math.max(...bars.map((b) => b.sales));
  const barAvg = bars.reduce((a, b) => a + b.sales, 0) / bars.length;

  // Lease expiries from the selected month on
  const upcoming = tenants
    .filter((t) => t.status === "active" && t.lease_end && t.lease_end >= selected)
    .sort((a, b) => a.lease_end!.localeCompare(b.lease_end!));

  // Top tenants this month
  const top = [...curRows].sort((a, b) => (b.sales ?? 0) - (a.sales ?? 0)).slice(0, 5);
  const tenantById = new Map(tenants.map((t) => [t.id, t]));

  // Movers vs same month last year
  const movers = curRows
    .filter((r) => (lyMap.get(r.tenant_id) ?? 0) > 0)
    .map((r) => ({ ...r, yoy: (r.sales ?? 0) / (lyMap.get(r.tenant_id) as number) - 1 }))
    .sort((a, b) => a.yoy - b.yoy);
  const decliners = movers.slice(0, 3);
  const gainers = movers.slice(-3).reverse();

  // Tenant mix and fixed rent roll (stepped / flat rent tenants from the occupancy database)
  const activeT = tenants.filter((x) => x.status === "active");
  const mix = (["revenue_sharing", "stepped", "flat", "flat_short"] as const).map((k) => ({ k, n: activeT.filter((x) => x.scheme === k).length, sqm: activeT.filter((x) => x.scheme === k).reduce((a, x) => a + (x.sqm ?? 0), 0) }));
  const fixed = activeT.filter((x) => x.scheme !== "revenue_sharing" && x.monthly_rent);
  const fixedRent = fixed.reduce((a, x) => a + (x.monthly_rent ?? 0), 0);
  const fixedSc = fixed.reduce((a, x) => a + (x.monthly_sc ?? 0), 0);
  const ytd = kpis.filter((k) => k.month.slice(0, 4) === selected.slice(0, 4) && k.month <= selected);
  const ytdGap = ytd.reduce((a, k) => a + k.gap, 0);

  const ml = (iso: string) => monthLabel(iso, true, lang);
  // changes between the last two weekly uploads
  const snaps = await getSnapshots().catch(() => []);
  let weekly: { n: number; added: number; removed: number; renewed: number; date: string | null } | null = null;
  if (snaps.length >= 2) {
    const [ps, cs, pr, cr] = await Promise.all([getSnapshotStores(snaps[1].id), getSnapshotStores(snaps[0].id), getSnapshotRenewals(snaps[1].id), getSnapshotRenewals(snaps[0].id)]);
    const ch = diff(ps, cs, pr, cr);
    weekly = { n: ch.length, added: ch.filter((c) => c.kind === "added").length, removed: ch.filter((c) => c.kind === "removed").length, renewed: ch.filter((c) => c.kind === "renewed" || c.kind === "renewal_status").length, date: snaps[0].report_date };
  }
  const monthOptions = [...kpis].reverse().map((k) => ({ value: k.month, label: ml(k.month) }));
  const openRecs = recs.filter((r) => r.status !== "done");
  const lyLabel = ml(shiftMonth(selected, -12));
  const dt = { up: t.up, down: t.down, vs: t.vs, noCompare: t.noCompare };
  const MIX_COLORS: Record<string, string> = { revenue_sharing: "#1f6b45", stepped: "#4fa774", flat: "#9fd3b5", flat_short: "#d6eadd" };
  const mixTotal = mix.reduce((a, m) => a + m.n, 0);

  return (
    <Shell openActions={openRecs.length}>
      <div className="page-head">
        <div>
          <h1>{t.dashboard}</h1>
          <p className="muted">{t.dashSub(ml(selected))}</p>
        </div>
        <div className="head-actions">
          <MonthPicker months={monthOptions} value={selected} />
          <Link href="/tenants" className="btn btn-primary">{t.allTenants}</Link>
        </div>
      </div>

      {weekly && (
        <Link href="/changes" className="week-banner">
          <b>{t.sinceLast}{weekly.date ? ` (${dateLabel(weekly.date, lang)})` : ""}:</b> {t.changesCount(weekly.n)} · +{weekly.added} {t.ch.added.toLowerCase()} · {weekly.removed} {t.ch.removed.toLowerCase()} · {weekly.renewed} {t.ch.renewed.toLowerCase()}
          <span className="week-link">{t.seeAll} →</span>
        </Link>
      )}

      <div className="grid">
        <StatCard featured title={t.tenantSales} value={rp(cur.sales, lang)} full={rpFull(cur.sales, lang)} delta={ly ? change(cur.sales, ly.sales) : null} deltaLabel={lyLabel} href="/#trends" t={dt} />
        <StatCard title={t.booked} value={rp(cur.booked, lang)} full={rpFull(cur.booked, lang)} delta={ly ? change(cur.booked, ly.booked) : null} deltaLabel={lyLabel} href="/#trends" t={dt} />
        <StatCard title={t.owed} value={rp(cur.owed, lang)} full={rpFull(cur.owed, lang)} delta={ly ? change(cur.owed, ly.owed) : null} deltaLabel={lyLabel} href="/#trends" t={dt} />
        <StatCard title={t.gap} value={rp(cur.gap, lang)} full={rpFull(cur.gap, lang)} sub={`${t.gapSub(ml(selected))} · ${t.ytd(selected.slice(0, 4))}: ${rp(ytdGap, lang)}`} href="/relief" />

        <div className="card span-2">
          <div className="card-head"><h3>{t.salesAnalytics}</h3><span className="muted small">{t.lastMonths(bars.length)}</span></div>
          <div className="pills">
            {bars.map((b) => {
              const h = Math.max(18, (b.sales / barMax) * 100);
              const isSel = b.month === selected;
              const cls = isSel ? "bar sel" : b.sales === barMax ? "bar max" : b.sales >= barAvg ? "bar above" : "bar below";
              return (
                <Link key={b.month} href={`/?month=${b.month.slice(0, 7)}`} className="pill-col" title={`${ml(b.month)}: ${rpFull(b.sales, lang)}`}>
                  <div className="pill-track">
                    {isSel && <span className="bar-tag">{rp(b.sales, lang)}</span>}
                    <div className={cls} style={{ height: `${h}%` }} />
                  </div>
                  <span className="pill-label">{monthShort(b.month, lang)}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>{t.reminders}</h3><span className="muted small">{t.upcoming(reminders.filter((r) => r.date >= today).length)}</span></div>
          {nextReminder ? (
            <>
              <div className="reminder-title">{titleCase(nextReminder.tenant.name)}: {nextReminder.title.toLowerCase()}</div>
              <div className="muted small">{dateLabel(nextReminder.date, lang)} · {nextReminder.detail}</div>
              <a href="#rent-changes" className="btn btn-primary btn-block"><IconCalendar size={16} /> {t.allRentChanges}</a>
            </>
          ) : <div className="muted">{t.noReminders}</div>}
        </div>

        <div className="card" id="leases">
          <div className="card-head"><h3>{t.leaseExpiries}</h3><Link href="/tenants?sort=lease" className="btn btn-outline btn-sm">{t.all}</Link></div>
          <ul className="list">
            {upcoming.slice(0, 4).map((x) => (
              <li key={x.id}>
                <span className={"cat-dot cat-" + (x.category ?? "other").replace(/[^a-z]/g, "")} />
                <div>
                  <div className="list-title">{titleCase(x.name)}</div>
                  <div className="muted tiny">{t.ends} {dateLabel(x.lease_end, lang)} · {t.schemes[x.scheme]}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="card span-2">
          <div className="card-head"><h3>{t.topTenants}</h3><Link href="/tenants" className="btn btn-outline btn-sm">{t.viewAll}</Link></div>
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
                    <div className="muted tiny">{titleCase(tn?.category ?? "")} · <b>{rp(r.sales, lang)}</b> {t.sales}{tn?.sqm ? ` · ${rp((r.sales ?? 0) / tn.sqm, lang)} ${t.perSqm}` : ""}</div>
                  </div>
                  {y == null ? <Pill tone="blue">{t.newTenant}</Pill> : y >= 0.05 ? <Pill tone="green">+{pct(y, 0, lang)} {t.yoy}</Pill> : y <= -0.05 ? <Pill tone="orange">{pct(y, 0, lang)} {t.yoy}</Pill> : <Pill tone="grey">{t.stable}</Pill>}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="card">
          <div className="card-head"><h3>{t.tenantMix}</h3><Link href="/tenants" className="btn btn-outline btn-sm">{t.all}</Link></div>
          <div className="mix-total"><b>{mixTotal}</b> <span className="muted small">{t.activeTenants}</span></div>
          <div className="mix-bar">
            {mix.filter((m) => m.n).map((m) => <span key={m.k} style={{ width: `${(m.n / mixTotal) * 100}%`, background: MIX_COLORS[m.k] }} title={`${t.schemes[m.k]}: ${m.n}`} />)}
          </div>
          <ul className="mix-list">
            {mix.map((m) => (
              <li key={m.k}>
                <Link href={`/tenants?scheme=${m.k}`}><span className="dot" style={{ background: MIX_COLORS[m.k] }} />{t.schemes[m.k]}</Link>
                <b>{m.n}</b>
              </li>
            ))}
          </ul>
        </div>

        <div className="card dark">
          <div className="card-head"><h3>{t.fixedRent}</h3></div>
          <div className="dark-value" title={rpFull(fixedRent, lang)}>{rp(fixedRent, lang)}</div>
          <div className="dark-sub">{t.fixedRentSub(fixed.length)}</div>
          <div className="dark-foot">{t.plusSc}: <b>{rp(fixedSc, lang)}</b></div>
        </div>

        <div className="card span-4" id="trends">
          <div className="card-head"><h3>{t.history}</h3><span className="muted small">{ml("2023-10-01")} – {ml(selected)}</span></div>
          <TrendChart rows={kpis.filter((k) => k.month <= selected)} lang={lang} t={{ tSales: t.tSales, tRev: t.tRev, tGap: t.tGap, tPsqm: t.tPsqm, tYield: t.tYield, lSales: t.lSales, lOwed: t.lOwed, lBooked: t.lBooked, lGap: t.lGap, lPsqm: t.lPsqm, lYield: t.lYield }} />
        </div>

        <div className="card span-4" id="rent-changes">
          <div className="card-head"><h3>{t.rentChangesTitle}</h3><span className="muted small">{t.window}</span></div>
          <div className="split">
            {(["new", "renewal"] as const).map((g) => {
              const list = reminders.filter((r) => r.group === g);
              return (
                <div key={g}>
                  <div className="split-h"><b>{g === "new" ? t.newTenantsH : t.renewalsH}</b> <span className="muted tiny">{g === "new" ? t.newTenantsSub : t.renewalsSub}</span></div>
                  <ul className="actions">
                    {list.map((r, i) => (
                      <li key={i} className={r.date < today ? "past" : ""}>
                        <div className={"date-chip k-" + r.kind}><b>{Number(r.date.slice(8, 10))}</b><span>{monthShort(r.date, lang)}</span></div>
                        <div className="grow">
                          <div className="list-title">{titleCase(r.tenant.name)} <span className="muted tiny">· {r.title}</span></div>
                          <div className="muted tiny">{r.detail}</div>
                        </div>
                        {r.kind === "opening" ? <Pill tone="blue">{t.pillOpening}</Pill> : r.kind === "renewal" ? <Pill tone="blue">{t.pillRenewal}</Pill> : r.kind === "rent_up" || r.kind === "pct_up" ? <Pill tone="green">{t.pillIncrease}</Pill> : r.kind === "pct_down" || r.kind === "rent_down" ? <Pill tone="orange">{t.pillDecrease}</Pill> : <Pill tone="grey">{t.pillRelief}</Pill>}
                      </li>
                    ))}
                    {list.length === 0 && <li className="muted">{t.nothing}</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card span-4">
          <div className="card-head"><h3>{t.movers}</h3><span className="muted small">{ml(selected)} {t.vs} {lyLabel}</span></div>
          <div className="movers">
            <div>
              <div className="movers-h up">{t.growing}</div>
              {gainers.map((r) => <div key={r.tenant_id} className="mover"><span>{titleCase(r.name)}</span><b className="up">+{pct(r.yoy, 0, lang)}</b></div>)}
            </div>
            <div>
              <div className="movers-h down">{t.declining}</div>
              {decliners.map((r) => <div key={r.tenant_id} className="mover"><span>{titleCase(r.name)}</span><b className="down">{pct(r.yoy, 0, lang)}</b></div>)}
            </div>
          </div>
        </div>

        <div className="card span-4" id="actions">
          <div className="card-head"><h3>{t.analystActions}</h3><span className="muted small">{openRecs.length} {t.open}</span></div>
          <ul className="actions">
            {recs.map((r) => (
              <li key={r.id}>
                <div className="rank">{r.rank}</div>
                <div className="grow">
                  <div className="list-title">{r.title}</div>
                  <div className="muted tiny">{r.detail}</div>
                  <div className="tiny action-meta">{r.owner} · {t.due} {dateLabel(r.due_date, lang)}</div>
                </div>
                {r.status === "done" ? <Pill tone="green">{t.statusDone}</Pill> : r.status === "in_progress" ? <Pill tone="orange">{t.statusProgress}</Pill> : <Pill tone="grey">{t.statusOpen}</Pill>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Shell>
  );
}
