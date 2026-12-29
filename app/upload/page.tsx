import Shell from "@/components/Shell";
import DocumentForm, { type SavedDoc } from "@/components/DocumentForm";
import DocumentList from "@/components/DocumentList";
import UploadForm from "@/components/UploadForm";
import { getSnapshots } from "@/lib/changes";
import { getLeaseTerms, getRecommendations, getSpecialTerms, getTenants } from "@/lib/data";
import { dateLabel, pct } from "@/lib/format";
import { getLang } from "@/lib/lang";
import { supabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Saved letters and the dates they fixed; only the server key can read these. */
async function getDocumentContext(): Promise<{ documents: SavedDoc[]; dates: Record<string, { value: string; note: string | null }> }> {
  const token = process.env.UPLOAD_TOKEN;
  if (!token) return { documents: [], dates: {} };
  const { data, error } = await supabase.rpc("document_context", { p_token: token });
  if (error) throw new Error(error.message);
  return data;
}

export default async function Upload() {
  const { lang, t, x } = await getLang();
  const [snaps, recs, tenants, terms, relief, saved] = await Promise.all([getSnapshots(), getRecommendations(), getTenants(), getLeaseTerms(), getSpecialTerms(), getDocumentContext()]);
  const fmtTime = (iso: string) =>
    new Date(iso).toLocaleString(lang === "id" ? "id-ID" : "en-GB", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <Shell openActions={recs.filter((r) => r.status !== "done").length}>
      <div className="page-head">
        <div>
          <h1>{t.upload}</h1>
          <p className="muted">{t.uploadSub}</p>
        </div>
      </div>
      <div className="grid">
        <div className="card span-2">
          <UploadForm t={t.uploadT} lang={lang} />
        </div>
        <div className="card span-2">
          <div className="card-head"><h3>{t.history2}</h3></div>
          {snaps.length === 0 ? <p className="muted">{t.noUploads}</p> : (
            <table className="table">
              <thead><tr><th>{t.reportDate}</th><th>{t.uploadedAt}</th><th className="r">{t.storesCol}</th><th className="r">{t.occCol}</th></tr></thead>
              <tbody>
                {snaps.map((s) => (
                  <tr key={s.id}>
                    <td><b>{dateLabel(s.report_date, lang)}</b></td>
                    <td className="muted">{fmtTime(s.uploaded_at)}</td>
                    <td className="r">{s.summary.stores ?? "–"}</td>
                    <td className="r">{s.summary.total_sqm ? pct(s.summary.occupied_sqm / s.summary.total_sqm, 1, lang) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card span-4" id="letters">
          <DocumentForm lang={lang} applies={x.applies} types={t.types} data={{
            docs: saved.documents, dates: saved.dates,
            tenants: tenants.map((n) => ({ id: n.id, name: n.name, unit: n.unit, sqm: n.sqm, status: n.status, scheme: n.scheme, lease_start: n.lease_start, lease_end: n.lease_end, contract_start: n.contract_start, first_opened: n.first_opened })).sort((a, b) => a.name.localeCompare(b.name)),
            terms: terms.map(({ id, tenant_id, kind, start_date, end_date, min_rent, rent_pct }) => ({ id, tenant_id, kind, start_date, end_date, min_rent, rent_pct })),
            relief: relief.map(({ id, tenant_id, type, applies_to, description, start_date, end_date, monthly_impact }) => ({ id, tenant_id, type, applies_to, description, start_date, end_date, monthly_impact })),
          }} />
        </div>
        <div className="card span-4"><DocumentList docs={saved.documents} lang={lang} /></div>
      </div>
    </Shell>
  );
}
