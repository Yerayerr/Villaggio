"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DOC } from "@/lib/docLabels";
import { dateLabel, titleCase } from "@/lib/format";
import type { Lang } from "@/lib/i18n";

type T = Record<"occ" | "ren" | "pw" | "pwHint" | "submit" | "working" | "done" | "seeChanges", string>;
type Conflict = { key: string; tenant: string; field: string; saved: string; excel: string; note: string | null };

export default function UploadForm({ t, lang }: { t: T; lang: Lang }) {
  const L = DOC[lang];
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; kept?: Conflict[] } | null>(null);
  const [ask, setAsk] = useState<Conflict[]>([]);
  const [choices, setChoices] = useState<Record<string, "saved" | "excel">>({});
  const reset = () => { setAsk([]); setChoices({}); };
  return (
    <form
      className="upload-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = new FormData(e.currentTarget);
        body.set("choices", JSON.stringify(choices));
        setBusy(true);
        setResult(null);
        try {
          const res = await fetch("/api/upload", { method: "POST", body });
          const j = await res.json();
          if (res.status === 409 && j.conflicts) setAsk(j.conflicts);
          else if (res.ok) {
            reset();
            setResult({ ok: true, text: `${t.done}${j.report_date ? ` (${dateLabel(j.report_date, lang)})` : ""}`, kept: j.kept });
            router.refresh();
          } else setResult({ ok: false, text: j.error ?? res.statusText });
        } catch (err: any) {
          setResult({ ok: false, text: String(err?.message ?? err) });
        }
        setBusy(false);
      }}
    >
      <label className="field"><span>{t.occ}</span><input type="file" name="occupancy" accept=".xlsx,.xls" required onChange={reset} /></label>
      <label className="field"><span>{t.ren}</span><input type="file" name="renewal" accept=".xlsx,.xls" required onChange={reset} /></label>
      <label className="field"><span>{t.pw}</span><input type="password" name="password" autoComplete="off" className="btn btn-outline input" /><small className="muted tiny">{t.pwHint}</small></label>
      {ask.length > 0 && (
        <div className="doc-change doc-ask">
          <b>{L.xlTitle}</b>
          <p className="muted small">{L.xlSub}</p>
          {ask.map((c) => (
            <fieldset key={`${c.key} ${c.field}`} className="doc-choice">
              <legend>{titleCase(c.tenant)}, {(L.xlFields[c.field] ?? c.field).toLowerCase()}</legend>
              <div className="doc-opts">
                {(["saved", "excel"] as const).map((v) => (
                  <label key={v} className={"doc-opt" + (choices[c.key] === v ? " doc-opt-on" : "")}>
                    <input type="radio" name={`c ${c.key} ${c.field}`} checked={choices[c.key] === v} onChange={() => setChoices((p) => ({ ...p, [c.key]: v }))} />
                    <span><b>{dateLabel(v === "saved" ? c.saved : c.excel, lang)}</b><small>{v === "saved" ? `${L.xlSaved}${c.note ? `: ${c.note}` : ""}` : L.xlExcel}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      <button className="btn btn-primary" disabled={busy || ask.some((c) => !choices[c.key])}>{busy ? t.working : ask.length ? L.xlContinue : t.submit}</button>
      {result && (
        <div className={"upload-result " + (result.ok ? "ok" : "err")} role="status">
          <span>{result.text}{result.kept?.length ? <><br />{L.xlKept(result.kept.length)}: {result.kept.map((c) => `${titleCase(c.tenant)} (${(L.xlFields[c.field] ?? c.field).toLowerCase()})`).join(", ")}.</> : null}</span>
          {result.ok && <Link href="/changes" className="btn btn-outline btn-sm">{t.seeChanges}</Link>}
        </div>
      )}
    </form>
  );
}
