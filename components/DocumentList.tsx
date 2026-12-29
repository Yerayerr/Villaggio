"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { DOC } from "@/lib/docLabels";
import { dateLabel } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import type { DocType } from "@/lib/letters";
import type { SavedDoc } from "./DocumentForm";

export default function DocumentList({ docs, lang }: { docs: SavedDoc[]; lang: Lang }) {
  const L = DOC[lang];
  const router = useRouter();
  const [armed, setArmed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function undo(id: number) {
    if (armed !== id) return setArmed(id);
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/documents", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      router.refresh();
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    }
    setArmed(null);
    setBusy(false);
  }
  return (
    <>
      <div className="card-head"><h3>{L.history}</h3></div>
      {err && <div className="upload-result err" role="alert">{err}</div>}
      {!docs.length ? <p className="muted">{L.noHistory}</p> : (
        <div className="table-wrap">
          <table className="table doc-table">
            <thead><tr><th>{L.doc}</th><th>{L.kind}</th><th>{L.tenant}</th><th>{L.date}</th><th>{L.savedOn}</th><th /></tr></thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id} className={d.status === "undone" ? "doc-off" : ""}>
                  <td><b>{d.summary || d.file_name}</b><div className="muted tiny">{[d.doc_no && `No. ${d.doc_no}`, d.file_name].filter(Boolean).join(" · ")}</div></td>
                  <td>{L.kinds[d.doc_type as DocType] ?? d.doc_type}<div className="muted tiny">{d.changes.length ? L.nChanges(d.changes.length) : L.noteOnly}</div></td>
                  <td>{d.tenants || "–"}</td>
                  <td className="nowrap">{d.doc_date ? dateLabel(d.doc_date, lang) : "–"}</td>
                  <td className="nowrap">{dateLabel(d.saved_at.slice(0, 10), lang)}</td>
                  <td className="r">{d.status === "undone" ? <span className="muted small">{L.undone}</span>
                    : <button className={"btn btn-sm " + (armed === d.id ? "btn-danger" : "btn-outline")} disabled={busy} onClick={() => undo(d.id)}>{armed === d.id ? L.undoSure : L.undo}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
