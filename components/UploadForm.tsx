"use client";
import { useState } from "react";
import Link from "next/link";

type L = Record<"occ" | "ren" | "pw" | "pwHint" | "submit" | "working" | "done" | "seeChanges", string>;

export default function UploadForm({ t }: { t: L }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      className="upload-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setResult(null);
        try {
          const res = await fetch("/api/upload", { method: "POST", body: new FormData(e.currentTarget) });
          const j = await res.json();
          setResult(res.ok ? { ok: true, text: `${t.done}${j.report_date ? ` (${j.report_date})` : ""}` } : { ok: false, text: j.error ?? res.statusText });
        } catch (err: any) {
          setResult({ ok: false, text: String(err?.message ?? err) });
        }
        setBusy(false);
      }}
    >
      <label className="field"><span>{t.occ}</span><input type="file" name="occupancy" accept=".xlsx,.xls" required /></label>
      <label className="field"><span>{t.ren}</span><input type="file" name="renewal" accept=".xlsx,.xls" required /></label>
      <label className="field"><span>{t.pw}</span><input type="password" name="password" autoComplete="off" className="btn btn-outline input" /><small className="muted tiny">{t.pwHint}</small></label>
      <button className="btn btn-primary" disabled={busy}>{busy ? t.working : t.submit}</button>
      {result && (
        <div className={"upload-result " + (result.ok ? "ok" : "err")}>
          {result.text} {result.ok && <Link href="/changes" className="btn btn-outline btn-sm">{t.seeChanges}</Link>}
        </div>
      )}
    </form>
  );
}
