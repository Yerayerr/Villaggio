import Link from "next/link";
import Shell from "@/components/Shell";
import { Pill } from "@/components/ui";
import { diff, getSnapshotRenewals, getSnapshotStores, getSnapshots, type Change, type Snapshot } from "@/lib/changes";
import { getRecommendations } from "@/lib/data";
import { dateLabel, pct, rp, titleCase } from "@/lib/format";
import { getLang } from "@/lib/lang";
import type { Lang, T } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const OCC_KINDS = ["added", "removed", "renewed", "lease_end", "rent", "scheme", "unit"];
const REN_KINDS = ["renewal_status", "renewal_new", "renewal_term", "renewal_deal"];
const TONE: Record<string, "green" | "orange" | "red" | "blue" | "grey"> = {
  added: "green", removed: "red", renewed: "blue", lease_end: "orange", rent: "green", scheme: "grey", unit: "grey",
  renewal_status: "blue", renewal_new: "green", renewal_term: "orange", renewal_deal: "green",
};

function fmt(v: unknown, kind: string, lang: Lang, t: T): string {
  if (v == null || v === "") return "–";
  if (typeof v === "number") return rp(v, lang);
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return dateLabel(String(v), lang);
  if (kind === "scheme" || kind === "added") return t.schemes[String(v)] ?? String(v);
  return titleCase(String(v));
}

function describe(c: Change, lang: Lang, t: T): string {
  const f = (v: unknown) => fmt(v, c.kind, lang, t);
  switch (c.kind) {
    case "added": return [c.after, t.schemes[c.note ?? ""] ?? c.note].filter(Boolean).join(" · ");
    case "removed": return [c.before, c.note ? `${t.ends} ${dateLabel(c.note, lang)}` : null].filter(Boolean).join(" · ");
    case "renewed": return `${f(c.before)} → ${f(c.after)}${c.note ? ` · ${t.until} ${dateLabel(c.note, lang)}` : ""}`;
    case "renewal_new": return [c.after ? titleCase(String(c.after)) : null, c.note === "new_tenant" ? t.newTenantsH : c.note ? `${t.ends} ${dateLabel(c.note, lang)}` : null].filter(Boolean).join(" · ");
    default: return `${f(c.before)} → ${f(c.after)}${c.note && c.kind.startsWith("renewal") ? ` · ${c.note}` : ""}`;
  }
}

function Delta({ cur, prev, fmtv, t, downIsGood }: { cur: number; prev: number | undefined; fmtv: (v: number) => string; t: T; downIsGood?: boolean }) {
  if (prev == null) return <div className="delta muted">–</div>;
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return <div className="delta muted">{t.noChange} {t.vsLast}</div>;
  const good = downIsGood ? d < 0 : d > 0;
  return <div className={"delta" + (good ? "" : " is-down")}><span className={"delta-badge " + (good ? "up" : "down")}>{d > 0 ? "+" : "−"}{fmtv(Math.abs(d))}</span><span>{t.vsLast}</span></div>;
}

export default async function Changes({ searchParams }: { searchParams: Promise<{ vs?: string }> }) {
  const { lang, t } = await getLang();
  const sp = await searchParams;
  const [snaps, recs] = await Promise.all([getSnapshots(), getRecommendations()]);
  const openActions = recs.filter((r) => r.status !== "done").length;
  const cur = snaps[0];
  const prev: Snapshot | undefined = snaps.find((s) => String(s.id) === sp.vs) ?? snaps[1];

  if (!cur || !prev) {
    return (
      <Shell openActions={openActions}>
        <div className="page-head"><div><h1>{t.changes}</h1><p className="muted">{t.needTwo}</p></div><div className="head-actions"><Link href="/upload" className="btn btn-primary">{t.upload}</Link></div></div>
        {cur && <SummaryCards cur={cur} prev={undefined} lang={lang} t={t} />}
      </Shell>
    );
  }

  const [ps, cs, pr, cr] = await Promise.all([getSnapshotStores(prev.id), getSnapshotStores(cur.id), getSnapshotRenewals(prev.id), getSnapshotRenewals(cur.id)]);
  const changes = diff(ps, cs, pr, cr);
  const label = (s: Snapshot) => dateLabel(s.report_date ?? s.uploaded_at.slice(0, 10), lang);

  const Section = ({ title, kinds }: { title: string; kinds: string[] }) => {
    const list = changes.filter((c) => kinds.includes(c.kind)).sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.store.localeCompare(b.store));
    return (
      <div className="card span-2">
        <div className="card-head"><h3>{title}</h3><span className="muted small">{t.changesCount(list.length)}</span></div>
        {list.length === 0 ? <p className="muted">{t.nothingChanged}</p> : (
          <ul className="actions change-list">
            {list.map((c, i) => (
              <li key={i}>
                <div className="grow">
                  <div className="list-title">{titleCase(c.store)}</div>
                  <div className="muted tiny">{describe(c, lang, t)}</div>
                </div>
                <Pill tone={TONE[c.kind]}>{t.ch[c.kind]}</Pill>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <Shell openActions={openActions}>
      <div className="page-head">
        <div>
          <h1>{t.changes}</h1>
          <p className="muted">{t.changesSub(label(prev), label(cur))}</p>
        </div>
        <div className="head-actions">
          <span className="muted small">{t.compareWith}</span>
          {snaps.slice(1, 6).map((s) => (
            <Link key={s.id} href={`/changes?vs=${s.id}`} className={"chip" + (s.id === prev.id ? " chip-on" : "")}>{label(s)}</Link>
          ))}
          <Link href="/upload" className="btn btn-primary">{t.upload}</Link>
        </div>
      </div>
      <SummaryCards cur={cur} prev={prev} lang={lang} t={t} />
      <div className="grid" style={{ marginTop: 18 }}>
        <Section title={t.occGroup} kinds={OCC_KINDS} />
        <Section title={t.renGroup} kinds={REN_KINDS} />
      </div>
    </Shell>
  );
}

function SummaryCards({ cur, prev, lang, t }: { cur: Snapshot; prev: Snapshot | undefined; lang: Lang; t: T }) {
  const s = cur.summary, p = prev?.summary;
  const occ = s.total_sqm ? s.occupied_sqm / s.total_sqm : 0;
  const pocc = p?.total_sqm ? p.occupied_sqm / p.total_sqm : undefined;
  const sqm = (v: number) => Math.round(v).toLocaleString(lang === "id" ? "id-ID" : "en-US");
  const count = (v: number) => String(Math.round(v));
  return (
    <div className="summary">
      <div className="card stat featured">
        <div className="stat-head"><span>{t.occupancy}</span></div>
        <div className="stat-value">{pct(occ, 1, lang)}</div>
        <Delta cur={occ} prev={pocc} fmtv={(v) => pct(v, 1, lang)} t={t} />
        <div className="tiny" style={{ opacity: 0.8, marginTop: 6 }}>{t.occupancySub(sqm(s.occupied_sqm), sqm(s.total_sqm))}</div>
      </div>
      <div className="card stat">
        <div className="stat-head"><span>{t.activeStores}</span></div>
        <div className="stat-value">{s.stores}</div>
        <Delta cur={s.stores} prev={p?.stores} fmtv={count} t={t} />
      </div>
      <div className="card stat">
        <div className="stat-head"><span>{t.vacantUnits}</span></div>
        <div className="stat-value">{s.vacant_units}</div>
        <Delta cur={s.vacant_units} prev={p?.vacant_units} fmtv={count} t={t} downIsGood />
      </div>
      <div className="card stat">
        <div className="stat-head"><span>{t.renewalsDue}</span></div>
        <div className="stat-value">{s.renewals_in_progress}</div>
        <div className="delta muted">{t.renewalsDueSub}</div>
      </div>
    </div>
  );
}
