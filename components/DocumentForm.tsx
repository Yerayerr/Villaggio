"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DOC, type DocLabels } from "@/lib/docLabels";
import { dateLabel, rpFull } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { readLetter, type Change, type DateField, type DocType, type Letter, type LetterTenant, type LetterTerm, type Warning } from "@/lib/letters";
import { closeReader, scanFile } from "@/lib/scan";

export type SavedRelief = { id: number; tenant_id: number; type: string; applies_to: string; description: string; start_date: string | null; end_date: string | null; monthly_impact: number | null };
export type SavedTerm = LetterTerm & { id: number };
export type SavedDoc = { id: number; file_name: string; sha: string | null; doc_type: string; doc_no: string | null; doc_date: string | null; tenants: string | null; summary: string | null; changes: unknown[]; status: string; saved_at: string };
type Data = {
  tenants: LetterTenant[]; terms: SavedTerm[]; relief: SavedRelief[]; docs: SavedDoc[];
  /** dates saved from letters: "TEAZZI:start" → value and note */
  dates: Record<string, { value: string; note: string | null }>;
};
type Choice = "doc" | "keep" | "add";
type Row = { key: number; c: Change; choice: Choice | null };
type Item = {
  key: number; file: File; state: "wait" | "reading" | "ready" | "failed" | "saving" | "saved"; progress?: string; error?: string;
  pages: string[]; total: number; sha: string;
  type: DocType; doc_no: string; doc_date: string; summary: string; warnings: Warning[]; rows: Row[];
};

let nextKey = 1;
const FIELD: Record<DateField, "first_opened" | "contract_start" | "lease_end"> = { opening: "first_opened", start: "contract_start", end: "lease_end" };
const overlaps = (a1: string | null, a2: string | null, b1: string, b2: string) => (!b2 || !a1 || a1 <= b2) && (!a2 || a2 >= b1);
const digits = (s: string) => { const n = Number(s.replace(/[^\d]/g, "")); return s.replace(/[^\d]/g, "") ? n : null; };

/** How a change compares with the dashboard: nothing there, the same, or something else (then the user is asked). */
type Check = { state: "incomplete" | "fresh" | "same" | "ask"; current: string[]; ids: number[]; twin?: boolean };
function check(c: Change, d: Data, L: DocLabels, lang: Lang): Check {
  const t = d.tenants.find((x) => x.id === c.tenant_id);
  if (!t) return { state: "incomplete", current: [], ids: [] };
  if (c.kind === "date") {
    if (!c.value) return { state: "incomplete", current: [], ids: [] };
    const cur = t[FIELD[c.field]];
    if (!cur) return { state: "fresh", current: [], ids: [] };
    if (cur === c.value) return { state: "same", current: [], ids: [] };
    const letter = d.dates[`${t.name}:${c.field}`];
    return { state: "ask", current: [`${dateLabel(cur, lang)} (${letter ? `${L.fromLetter}: ${letter.note ?? ""}` : L.fromExcel})`], ids: [] };
  }
  if (!c.start || (c.kind === "terms" && !c.end) || (c.end && c.end < c.start)) return { state: "incomplete", current: [], ids: [] };
  if (c.kind === "relief") {
    if (!c.description.trim()) return { state: "incomplete", current: [], ids: [] };
    const hits = d.relief.filter((r) => r.tenant_id === t.id && (r.type === "other") === (c.type === "other") && (c.type !== "other" || r.start_date === c.start)
      && (r.applies_to === c.applies_to || r.applies_to === "both" || c.applies_to === "both") && overlaps(r.start_date, r.end_date, c.start, c.end));
    if (!hits.length) return { state: "fresh", current: [], ids: [] };
    return {
      state: "ask", ids: hits.map((r) => r.id), twin: hits.some((r) => r.type === c.type && r.start_date === c.start && (r.end_date ?? "") === c.end),
      current: hits.map((r) => `${r.description} · ${dateLabel(r.start_date, lang)} – ${r.end_date ? dateLabel(r.end_date, lang) : L.open}${r.monthly_impact ? ` · ${rpFull(r.monthly_impact, lang)}` : ""}`),
    };
  }
  if (c.pct == null && c.min_rent == null) return { state: "incomplete", current: [], ids: [] };
  const hits = d.terms.filter((r) => r.tenant_id === t.id && ((r.kind === "percentage" && c.pct != null) || (r.kind === "minimum" && c.min_rent != null)) && overlaps(r.start_date, r.end_date, c.start, c.end));
  if (!hits.length) return { state: "fresh", current: [], ids: [] };
  const covers = (kind: string, ok: (r: SavedTerm) => boolean) => hits.some((r) => r.kind === kind && ok(r) && (!r.start_date || r.start_date <= c.start) && (!r.end_date || r.end_date >= c.end));
  const same = (c.pct == null || covers("percentage", (r) => Math.abs((r.rent_pct ?? 0) * 100 - c.pct!) < 0.001)) && (c.min_rent == null || covers("minimum", (r) => r.min_rent === c.min_rent));
  if (same) return { state: "same", current: [], ids: [] };
  return { state: "ask", ids: hits.map((r) => r.id), current: hits.map((r) => `${r.kind === "percentage" ? `${+((r.rent_pct ?? 0) * 100).toFixed(2)}%` : rpFull(r.min_rent, lang)} · ${dateLabel(r.start_date, lang)} – ${r.end_date ? dateLabel(r.end_date, lang) : L.open}`) };
}

export default function DocumentForm({ lang, data, applies, types }: { lang: Lang; data: Data; applies: Record<string, string>; types: Record<string, string> }) {
  const L = DOC[lang];
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const busy = useRef(false);
  const patch = (key: number, p: Partial<Item> | ((i: Item) => Partial<Item>)) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...(typeof p === "function" ? p(i) : p) } : i)));

  const add = (files: FileList | File[]) => {
    const list = [...files].map((file): Item => {
      const ok = file.type === "application/pdf" || /^image\/(jpeg|png|webp)$/.test(file.type) || /\.(pdf|jpe?g|png|webp)$/i.test(file.name);
      return { key: nextKey++, file, state: ok ? "wait" : "failed", error: ok ? undefined : L.badType, pages: [], total: 0, sha: "", type: "other", doc_no: "", doc_date: "", summary: "", warnings: [], rows: [] };
    });
    setItems((all) => [...all, ...list]);
  };

  // read one file at a time
  useEffect(() => {
    if (busy.current) return;
    const next = items.find((i) => i.state === "wait");
    if (!next) return;
    busy.current = true;
    patch(next.key, { state: "reading" });
    scanFile(next.file, (a, b) => patch(next.key, { progress: L.page(a, b) }))
      .then((s) => {
        const l: Letter = readLetter(s.text, next.file.name, data.tenants, data.terms)[0];
        patch(next.key, {
          state: "ready", pages: s.pages, total: s.total, sha: s.sha, type: l.type, doc_no: l.doc_no ?? "", doc_date: l.doc_date ?? "",
          summary: !l.subject ? next.file.name.replace(/\.\w+$/, "") : l.name && !l.subject.toUpperCase().includes(l.name.toUpperCase()) ? `${l.subject}, ${l.name}` : l.subject, warnings: l.warnings, rows: l.changes.map((c) => ({ key: nextKey++, c, choice: null })),
        });
      })
      .catch((e) => patch(next.key, { state: "failed", error: String(e?.message ?? e) }))
      .finally(() => {
        busy.current = false;
        setItems((all) => { if (!all.some((i) => i.state === "wait")) void closeReader(); return [...all]; });
      });
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const drop = (i: Item) => { i.pages.forEach((u) => URL.revokeObjectURL(u)); setItems((all) => all.filter((x) => x.key !== i.key)); };

  async function save(i: Item, rows: Row[]) {
    patch(i.key, { state: "saving", error: undefined });
    const send = rows.map(({ c, choice }) => {
      const k = check(c, data, L, lang);
      if (k.state === "same" || choice === "keep") return null;
      return c.kind === "relief" ? { ...c, replace: choice === "doc" ? k.ids : [] } : c;
    }).filter(Boolean);
    const names = [...new Set(rows.map((r) => data.tenants.find((t) => t.id === r.c.tenant_id)?.name).filter(Boolean))].join(", ");
    try {
      const r = await fetch("/api/documents", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ doc: { file_name: i.file.name, sha: i.sha, doc_type: i.type, doc_no: i.doc_no, doc_date: i.doc_date, tenants: names, summary: i.summary }, changes: send }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      patch(i.key, { state: "saved" });
      router.refresh();
    } catch (e: any) {
      patch(i.key, { state: "ready", error: String(e?.message ?? e) });
    }
  }

  return (
    <div className="docs">
      <div className="card-head"><div><h3>{L.title}</h3><p className="muted small">{L.sub}</p></div></div>
      <label className={"drop" + (over ? " drop-on" : "")} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
        <b>{L.drop}</b>
        <span className="muted tiny">{L.dropHint}</span>
        <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
      </label>
      {items.map((i) => i.state === "ready" || i.state === "saving"
        ? <Review key={i.key} i={i} L={L} lang={lang} data={data} applies={applies} types={types} patch={(p) => patch(i.key, p)} onSave={(rows) => save(i, rows)} onDrop={() => drop(i)} />
        : (
          <div key={i.key} className={"doc-line" + (i.state === "failed" ? " doc-bad" : i.state === "saved" ? " doc-ok" : "")} role="status">
            <b>{i.file.name}</b>
            <span>{i.state === "wait" ? L.waiting : i.state === "reading" ? `${L.reading}${i.progress ? `, ${i.progress}` : ""}…` : i.state === "saved" ? L.saved : `${L.failed}. ${i.error ?? ""}`}</span>
            {(i.state === "failed" || i.state === "saved") && <button type="button" className="round-btn" onClick={() => drop(i)} aria-label={L.discard}>×</button>}
          </div>
        ))}
    </div>
  );
}

function Review({ i, L, lang, data, applies, types, patch, onSave, onDrop }: {
  i: Item; L: DocLabels; lang: Lang; data: Data; applies: Record<string, string>; types: Record<string, string>;
  patch: (p: Partial<Item> | ((i: Item) => Partial<Item>)) => void; onSave: (rows: Row[]) => void; onDrop: () => void;
}) {
  const [page, setPage] = useState(0);
  const checks = useMemo(() => i.rows.map((r) => check(r.c, data, L, lang)), [i.rows, data, L, lang]);
  const open = i.rows.filter((r, n) => checks[n].state === "ask" && !r.choice).length;
  const holes = checks.some((c) => c.state === "incomplete");
  const writes = i.rows.some((r, n) => checks[n].state === "fresh" || (checks[n].state === "ask" && r.choice !== "keep"));
  const dup = data.docs.find((d) => d.status === "saved" && ((d.sha && d.sha === i.sha) || (i.doc_no && d.doc_no === i.doc_no)));
  const saving = i.state === "saving";
  const tenant = i.rows[0]?.c.tenant_id ?? null;

  // editing a value can change the answer needed, so the choice starts over
  const setRow = (key: number, c: Change) => patch((x) => ({ rows: x.rows.map((r) => (r.key === key ? { ...r, c, choice: null } : r)) }));
  const setChoice = (key: number, choice: Choice) => patch((x) => ({ rows: x.rows.map((r) => (r.key === key ? { ...r, choice } : r)) }));
  const addRow = (c: Change) => patch((x) => ({ rows: [...x.rows, { key: nextKey++, c, choice: null }] }));

  return (
    <section className="doc-review" aria-label={i.file.name}>
      <div className="doc-page">
        {i.pages[page] && <a href={i.pages[page]} target="_blank" rel="noreferrer" title={L.openPage}><img src={i.pages[page]} alt={`${i.file.name}, ${L.page(page + 1, i.pages.length)}`} /></a>}
        <div className="chips">
          {i.pages.length > 1 && i.pages.map((_, n) => <button type="button" key={n} className={"chip chip-sm" + (n === page ? " chip-on" : "")} onClick={() => setPage(n)}>{n + 1}</button>)}
          {i.total > i.pages.length && <span className="muted tiny">{L.readPages(i.pages.length, i.total)}</span>}
        </div>
      </div>
      <div className="doc-body">
        <div className="doc-title"><b>{i.file.name}</b><button type="button" className="round-btn" onClick={onDrop} disabled={saving} aria-label={L.discard} title={L.discard}>×</button></div>
        {dup && <div className="doc-note doc-warn">{L.dup(dateLabel(dup.saved_at.slice(0, 10), lang))}</div>}
        {i.warnings.filter((w) => !(w === "no_tenant" && tenant) && !(w === "nothing_found" && i.rows.length)).map((w) => <div key={w} className="doc-note">{L.warn[w]}</div>)}
        <label className="field"><span>{L.about}</span><textarea rows={2} value={i.summary} onChange={(e) => patch({ summary: e.target.value })} /></label>
        <div className="doc-3">
          <label className="field"><span>{L.kind}</span><select value={i.type} onChange={(e) => patch({ type: e.target.value as DocType })}>{Object.entries(L.kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="field"><span>{L.no}</span><input value={i.doc_no} onChange={(e) => patch({ doc_no: e.target.value })} /></label>
          <label className="field"><span>{L.date}</span><input type="date" value={i.doc_date} onChange={(e) => patch({ doc_date: e.target.value })} /></label>
        </div>
        <h4>{L.changes}</h4>
        {!i.rows.length && <p className="muted small">{L.none}</p>}
        {i.rows.map((r, n) => (
          <ChangeCard key={r.key} r={r} k={checks[n]} L={L} lang={lang} data={data} applies={applies} types={types}
            set={(c) => setRow(r.key, c)} choose={(c) => setChoice(r.key, c)} remove={() => patch((x) => ({ rows: x.rows.filter((y) => y.key !== r.key) }))} />
        ))}
        <div className="chips doc-add">
          <button type="button" className="chip" onClick={() => addRow({ kind: "date", tenant_id: tenant, field: "end", value: "" })}>{L.addDate}</button>
          <button type="button" className="chip" onClick={() => addRow({ kind: "relief", tenant_id: tenant, type: "rent_relief", applies_to: "rent", description: "", amount: null, start: "", end: "" })}>{L.addRelief}</button>
          <button type="button" className="chip" onClick={() => addRow({ kind: "terms", tenant_id: tenant, start: "", end: "", pct: null, min_rent: null })}>{L.addTerms}</button>
        </div>
        {i.error && <div className="upload-result err" role="alert">{i.error}</div>}
        <div className="doc-foot">
          <span className="small muted">{holes ? L.fill : open ? L.answer(open) : ""}</span>
          <button type="button" className="btn btn-primary" disabled={saving || holes || open > 0} onClick={() => onSave(i.rows)}>{saving ? L.saving : writes ? L.save : L.saveNote}</button>
        </div>
      </div>
    </section>
  );
}

function ChangeCard({ r, k, L, lang, data, applies, types, set, choose, remove }: {
  r: Row; k: Check; L: DocLabels; lang: Lang; data: Data; applies: Record<string, string>; types: Record<string, string>;
  set: (c: Change) => void; choose: (c: Choice) => void; remove: () => void;
}) {
  const c = r.c;
  const radio = (v: Choice, title: string, hint: string) => (
    <label className={"doc-opt" + (r.choice === v ? " doc-opt-on" : "")}><input type="radio" name={`choice-${r.key}`} checked={r.choice === v} onChange={() => choose(v)} /><span><b>{title}</b><small>{hint}</small></span></label>
  );
  const money = (v: number | null) => (v == null ? "" : v.toLocaleString(lang === "id" ? "id-ID" : "en-US"));
  return (
    <div className={"doc-change" + (k.state === "ask" && !r.choice ? " doc-ask" : "") + (r.choice === "keep" || k.state === "same" ? " doc-off" : "")}>
      <div className="doc-3">
        <label className="field"><span>{L.tenant}</span>
          <select value={c.tenant_id ?? ""} onChange={(e) => set({ ...c, tenant_id: Number(e.target.value) || null })}>
            <option value="">{L.pick}</option>
            {data.tenants.map((t) => <option key={t.id} value={t.id}>{t.name}{t.status === "active" ? "" : ` (${L.ended})`}</option>)}
          </select>
        </label>
        {c.kind === "date" && <>
          <label className="field"><span>{L.field}</span><select value={c.field} onChange={(e) => set({ ...c, field: e.target.value as DateField })}>{Object.entries(L.fields).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label className="field"><span>{L.newDate}</span><input type="date" value={c.value} onChange={(e) => set({ ...c, value: e.target.value })} /></label>
        </>}
        {c.kind === "relief" && <>
          <label className="field"><span>{L.type}</span><select value={c.type} onChange={(e) => set({ ...c, type: e.target.value as typeof c.type })}>{Object.entries(types).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label className="field"><span>{L.appliesTo}</span><select value={c.applies_to} onChange={(e) => set({ ...c, applies_to: e.target.value as typeof c.applies_to })}>{Object.entries(applies).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        </>}
        {c.kind === "terms" && <>
          <label className="field"><span>{L.pct}</span><input type="number" step="0.1" min="0" max="100" value={c.pct ?? ""} onChange={(e) => set({ ...c, pct: e.target.value === "" ? null : Number(e.target.value) })} /></label>
          <label className="field"><span>{L.min}</span><input inputMode="numeric" value={money(c.min_rent)} onChange={(e) => set({ ...c, min_rent: digits(e.target.value) })} /></label>
        </>}
      </div>
      {c.kind === "relief" && <label className="field"><span>{L.desc}</span><textarea rows={2} value={c.description} onChange={(e) => set({ ...c, description: e.target.value })} /></label>}
      {c.kind !== "date" && (
        <div className="doc-3">
          <label className="field"><span>{L.from}</span><input type="date" value={c.start} onChange={(e) => set({ ...c, start: e.target.value })} /></label>
          <label className="field"><span>{L.until}</span><input type="date" value={c.end} min={c.start || undefined} onChange={(e) => set({ ...c, end: e.target.value })} /></label>
          {c.kind === "relief" && <label className="field" title={L.amountHint}><span>{L.amount}</span><input inputMode="numeric" value={money(c.amount)} onChange={(e) => set({ ...c, amount: digits(e.target.value) })} /></label>}
        </div>
      )}
      {k.state === "ask" && (
        <fieldset className="doc-choice">
          <legend>{k.twin ? `${L.reliefSame} ` : ""}{c.kind === "relief" ? L.reliefConflict : L.conflict}</legend>
          <ul>{k.current.map((x) => <li key={x}>{x}</li>)}</ul>
          <div className="doc-opts">
            {c.kind === "relief" ? <>{radio("doc", L.replace, L.replaceHint)}{radio("add", L.addToo, L.addTooHint)}{radio("keep", L.keep, L.keepHint)}</>
              : <>{radio("doc", L.useDoc, c.kind === "date" ? dateLabel(c.value, lang) : [c.pct != null ? `${c.pct}%` : "", c.min_rent != null ? rpFull(c.min_rent, lang) : ""].filter(Boolean).join(", "))}{radio("keep", L.keepNow, L.keepHint)}</>}
          </div>
        </fieldset>
      )}
      <div className="doc-state">
        <span className={"small " + (k.state === "fresh" ? "up" : "muted")}>{k.state === "same" ? L.same : k.state === "fresh" ? L.fresh : ""}</span>
        <button type="button" className="doc-del" onClick={remove}>{L.remove}</button>
      </div>
    </div>
  );
}
