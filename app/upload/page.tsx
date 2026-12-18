import Shell from "@/components/Shell";
import UploadForm from "@/components/UploadForm";
import { getSnapshots } from "@/lib/changes";
import { getRecommendations } from "@/lib/data";
import { dateLabel, pct } from "@/lib/format";
import { getLang } from "@/lib/lang";

export const dynamic = "force-dynamic";

export default async function Upload() {
  const { lang, t } = await getLang();
  const [snaps, recs] = await Promise.all([getSnapshots(), getRecommendations()]);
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
          <UploadForm t={t.uploadT} />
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
      </div>
    </Shell>
  );
}
