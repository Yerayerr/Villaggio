import Link from "next/link";
import Shell from "@/components/Shell";
import MonthPicker from "@/components/MonthPicker";
import TrendChart from "@/components/TrendChart";
import { Avatar, Pill, StatCard } from "@/components/ui";
import { IconCalendar } from "@/components/Icons";
import { getLeaseTerms, getMonthlyKpis, getRecommendations, getSpecialTerms, getTenantMonths, getTenants } from "@/lib/data";
import { buildReminders, type Reminder } from "@/lib/reminders";
import { isConfigured } from "@/lib/supabase";
import { change, dateLabel, monthLabel, pct, rp, shiftMonth, titleCase } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  if (!isConfigured) {
    return <Shell><div className="card">Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to load data.</div></Shell>;
  }
  const sp = await searchParams;
  const [kpisAll, tenants, recs, terms, special] = await Promise.all([getMonthlyKpis(), getTenants(), getRecommendations(), getLeaseTerms(), getSpecialTerms()]);
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // Jakarta date
  const reminders = buildReminders(tenants, terms, special, today);
  const nextReminder: Reminder | undefined = reminders.find((r) => r.date >= today) ?? reminders.at(-1);
  const kpis = kpisAll.filter((k) => k.sales > 0);
  const latest = kpis[kpis.length - 1]?.month;
  const wanted = sp.month ? `${sp.month}-01` : latest;
  const selected = kpis.find((k) => k.month === wanted)?.month ?? latest;
  const idx = kpis.findIndex((k) => k.month === selected);
  const cur = kpis[idx];
  const ly = kpisAll.find((k) => k.month === shiftMonth(selected, -12));
  const pm = kpis[idx - 1];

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
  const next = upcoming[0];
  const sameDay = next ? upcoming.filter((t) => t.lease_end === next.lease_end) : [];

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

  // Revenue collection gauge
  const collected = cur.owed ? cur.booked / cur.owed : 0;
  const ytd = kpis.filter((k) => k.month.slice(0, 4) === selected.slice(0, 4) && k.month <= selected);
  const ytdGap = ytd.reduce((a, k) => a + k.gap, 0);

  const monthOptions = [...kpis].reverse().map((k) => ({ value: k.month, label: monthLabel(k.month, true) }));
  const openRecs = recs.filter((r) => r.status !== "done");

  return (
    <Shell openActions={openRecs.length}>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">Leasing and revenue sharing for {monthLabel(selected, true)}, straight from Supabase.</p>
        </div>
        <div className="head-actions">
          <MonthPicker months={monthOptions} value={selected} />
          <Link href="/tenants" className="btn btn-primary">All tenants</Link>
        </div>
      </div>

      <div className="grid">
        <StatCard featured title="Tenant sales" value={rp(cur.sales)} delta={ly ? change(cur.sales, ly.sales) : null} deltaLabel={monthLabel(shiftMonth(selected, -12), true)} href="/#trends" />
        <StatCard title="Booked revenue" value={rp(cur.booked)} delta={ly ? change(cur.booked, ly.booked) : null} deltaLabel={monthLabel(shiftMonth(selected, -12), true)} href="/#trends" />
        <StatCard title="Owed per lease" value={rp(cur.owed)} delta={ly ? change(cur.owed, ly.owed) : null} deltaLabel={monthLabel(shiftMonth(selected, -12), true)} href="/#trends" />
        <StatCard title="Trading tenants" value={String(cur.tenants_trading)} sub={`${Math.round(cur.trading_sqm).toLocaleString("en-US")} sqm trading${pm ? ` · ${cur.tenants_trading - pm.tenants_trading >= 0 ? "+" : ""}${cur.tenants_trading - pm.tenants_trading} vs ${monthLabel(pm.month)}` : ""}`} href="/tenants" />

        <div className="card span-2">
          <div className="card-head"><h3>Sales analytics</h3><span className="muted small">Last {bars.length} months</span></div>
          <div className="pills">
            {bars.map((b) => {
              const h = Math.max(18, (b.sales / barMax) * 100);
              const isSel = b.month === selected;
              const cls = isSel ? "bar sel" : b.sales === barMax ? "bar max" : b.sales >= barAvg ? "bar above" : "bar below";
              return (
                <Link key={b.month} href={`/?month=${b.month.slice(0, 7)}`} className="pill-col" title={`${monthLabel(b.month, true)}: ${rp(b.sales)}`}>
                  <div className="pill-track">
                    {isSel && <span className="bar-tag">{rp(b.sales)}</span>}
                    <div className={cls} style={{ height: `${h}%` }} />
                  </div>
                  <span className="pill-label">{monthLabel(b.month).slice(0, 3)}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>Reminders</h3><span className="muted small">{reminders.filter((r) => r.date >= today).length} upcoming</span></div>
          {nextReminder ? (
            <>
              <div className="reminder-title">{titleCase(nextReminder.tenant.name)}: {nextReminder.title.toLowerCase()}</div>
              <div className="muted small">{dateLabel(nextReminder.date)} · {nextReminder.detail}</div>
              <a href="#rent-changes" className="btn btn-primary btn-block"><IconCalendar size={16} /> All rent changes</a>
            </>
          ) : <div className="muted">No rent changes or openings in the next 6 months.</div>}
        </div>

        <div className="card" id="leases">
          <div className="card-head"><h3>Lease expiries</h3><Link href="/tenants?sort=lease" className="btn btn-outline btn-sm">All</Link></div>
          <ul className="list">
            {upcoming.slice(0, 4).map((t) => (
              <li key={t.id}>
                <span className={"cat-dot cat-" + (t.category ?? "other").replace(/[^a-z]/g, "")} />
                <div>
                  <div className="list-title">{titleCase(t.name)}</div>
                  <div className="muted tiny">Ends {dateLabel(t.lease_end)}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="card span-2">
          <div className="card-head"><h3>Top tenants</h3><Link href="/tenants" className="btn btn-outline btn-sm">+ View all</Link></div>
          <ul className="people">
            {top.map((r) => {
              const t = tenantById.get(r.tenant_id);
              const prev = lyMap.get(r.tenant_id) ?? 0;
              const y = prev ? (r.sales ?? 0) / prev - 1 : null;
              return (
                <li key={r.tenant_id}>
                  <Avatar name={r.name} />
                  <div className="grow">
                    <div className="list-title">{titleCase(r.name)}</div>
                    <div className="muted tiny">{titleCase(t?.category ?? "")} · <b>{rp(r.sales)}</b> sales · {t?.sqm ? `${rp((r.sales ?? 0) / t.sqm)} / sqm` : ""}</div>
                  </div>
                  {y == null ? <Pill tone="blue">New</Pill> : y >= 0.05 ? <Pill tone="green">+{pct(y, 0)} YoY</Pill> : y <= -0.05 ? <Pill tone="orange">{pct(y, 0)} YoY</Pill> : <Pill tone="grey">Stable</Pill>}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="card">
          <div className="card-head"><h3>Revenue collection</h3></div>
          <Gauge value={collected} />
          <div className="legend center">
            <span><span className="dot" style={{ background: "#1f6b45" }} />Booked</span>
            <span><span className="dot hatch" />Not booked</span>
          </div>
        </div>

        <div className="card dark">
          <div className="card-head"><h3>Revenue gap</h3></div>
          <div className="dark-value">{rp(cur.gap, 2)}</div>
          <div className="dark-sub">owed but not booked in {monthLabel(selected, true)}</div>
          <div className="dark-foot">{selected.slice(0, 4)} to date: <b>{rp(ytdGap)}</b></div>
        </div>

        <div className="card span-4" id="trends">
          <div className="card-head"><h3>Historical movements</h3><span className="muted small">Oct 2023 – {monthLabel(selected, true)}</span></div>
          <TrendChart rows={kpis.filter((k) => k.month <= selected)} />
        </div>

        <div className="card span-2" id="rent-changes">
          <div className="card-head"><h3>Rent changes &amp; openings</h3><span className="muted small">Last 45 days · next 6 months</span></div>
          <ul className="actions">
            {reminders.map((r, i) => (
              <li key={i} className={r.date < today ? "past" : ""}>
                <div className={"date-chip k-" + r.kind}><b>{dateLabel(r.date).split(",")[0].split(" ")[1]}</b><span>{dateLabel(r.date).split(" ")[0]}</span></div>
                <div className="grow">
                  <div className="list-title">{titleCase(r.tenant.name)} <span className="muted tiny">· {r.title}</span></div>
                  <div className="muted tiny">{r.detail}</div>
                </div>
                {r.kind === "opening" ? <Pill tone="blue">Opening</Pill> : r.kind === "rent_up" || r.kind === "pct_up" ? <Pill tone="green">Increase</Pill> : r.kind === "pct_down" ? <Pill tone="orange">Decrease</Pill> : <Pill tone="grey">Relief ends</Pill>}
              </li>
            ))}
            {reminders.length === 0 && <li className="muted">Nothing in this window.</li>}
          </ul>
        </div>

        <div className="card span-2">
          <div className="card-head"><h3>Movers vs last year</h3><span className="muted small">{monthLabel(selected, true)} vs {monthLabel(shiftMonth(selected, -12), true)}</span></div>
          <div className="movers">
            <div>
              <div className="movers-h up">Growing</div>
              {gainers.map((r) => <div key={r.tenant_id} className="mover"><span>{titleCase(r.name)}</span><b className="up">+{pct(r.yoy, 0)}</b></div>)}
            </div>
            <div>
              <div className="movers-h down">Declining</div>
              {decliners.map((r) => <div key={r.tenant_id} className="mover"><span>{titleCase(r.name)}</span><b className="down">{pct(r.yoy, 0)}</b></div>)}
            </div>
          </div>
        </div>

        <div className="card span-4" id="actions">
          <div className="card-head"><h3>Analyst actions</h3><span className="muted small">{openRecs.length} open</span></div>
          <ul className="actions">
            {recs.map((r) => (
              <li key={r.id}>
                <div className="rank">{r.rank}</div>
                <div className="grow">
                  <div className="list-title">{r.title}</div>
                  <div className="muted tiny">{r.detail}</div>
                  <div className="tiny action-meta">{r.owner} · due {dateLabel(r.due_date)}</div>
                </div>
                {r.status === "done" ? <Pill tone="green">Done</Pill> : r.status === "in_progress" ? <Pill tone="orange">In progress</Pill> : <Pill tone="grey">Open</Pill>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Shell>
  );
}

function Gauge({ value }: { value: number }) {
  const v = Math.max(0, Math.min(1, value));
  const R = 80, cx = 100, cy = 100, sw = 26;
  const pt = (a: number) => [cx - R * Math.cos(a * Math.PI), cy - R * Math.sin(a * Math.PI)];
  const arc = (a0: number, a1: number) => {
    const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
    return `M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1}`;
  };
  return (
    <div className="gauge">
      <svg viewBox="0 0 200 115">
        <defs>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#eef3f0" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#9db8a8" strokeWidth="2.4" />
          </pattern>
        </defs>
        <path d={arc(0, 1)} stroke="url(#hatch)" strokeWidth={sw} fill="none" strokeLinecap="round" />
        {v > 0.01 && <path d={arc(0, v)} stroke="#1f6b45" strokeWidth={sw} fill="none" strokeLinecap="round" />}
      </svg>
      <div className="gauge-label">
        <div className="gauge-value">{(v * 100).toFixed(0)}%</div>
      </div>
      <div className="muted tiny center-text">of lease-owed revenue booked</div>
    </div>
  );
}
