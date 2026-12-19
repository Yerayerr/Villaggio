"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Opt = { id: number; name: string; scheme: string; terms: string };
type L = {
  add: string; title: string; tenant: string; pick: string; appliesTo: string; type: string; scheme: string; schemePh: string; relief: string; reliefPh: string;
  amount: string; amountHint: string; from: string; until: string; untilHint: string; save: string; saving: string; saved: string; cancel: string;
  applies: Record<string, string>; types: Record<string, string>;
};

/** "+" button on the Relief page: a form for a newly released rent relief document. */
export default function ReliefForm({ tenants, l, today }: { tenants: Opt[]; l: L; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [f, setF] = useState({ tenant_id: "", applies_to: "rent", type: "rent_relief", scheme: "", relief: "", amount: "", start: today, end: "" });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/relief", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      setMsg({ ok: true, text: l.saved });
      setF({ tenant_id: "", applies_to: "rent", type: "rent_relief", scheme: "", relief: "", amount: "", start: today, end: "" });
      router.refresh();
    } catch (err: any) {
      setMsg({ ok: false, text: String(err.message ?? err) });
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <>
        <button className="btn btn-primary" onClick={() => { setOpen(true); setMsg(null); }}><span className="plus">+</span> {l.add}</button>
        {msg?.ok ? <span className="small up">{msg.text}</span> : null}
      </>
    );
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
      <form className="card modal" onSubmit={submit}>
        <div className="card-head"><h3>{l.title}</h3><button type="button" className="round-btn" onClick={() => setOpen(false)} aria-label={l.cancel}>×</button></div>
        <label className="field">
          <span>{l.tenant}</span>
          <select required value={f.tenant_id} onChange={(e) => { const t = tenants.find((x) => String(x.id) === e.target.value); setF((p) => ({ ...p, tenant_id: e.target.value, scheme: p.scheme || (t ? `${t.scheme}${t.terms ? `: ${t.terms}` : ""}` : "") })); }}>
            <option value="">{l.pick}</option>
            {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <div className="field-row">
          <label className="field">
            <span>{l.appliesTo}</span>
            <select value={f.applies_to} onChange={(e) => set("applies_to", e.target.value)}>
              {Object.entries(l.applies).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{l.type}</span>
            <select value={f.type} onChange={(e) => set("type", e.target.value)}>
              {Object.entries(l.types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <label className="field"><span>{l.scheme}</span><textarea rows={2} value={f.scheme} placeholder={l.schemePh} onChange={(e) => set("scheme", e.target.value)} /></label>
        <label className="field"><span>{l.relief}</span><textarea rows={3} required value={f.relief} placeholder={l.reliefPh} onChange={(e) => set("relief", e.target.value)} /></label>
        <label className="field"><span>{l.amount}</span><input inputMode="numeric" value={f.amount} onChange={(e) => set("amount", e.target.value)} placeholder="10000000" /><small className="muted">{l.amountHint}</small></label>
        <div className="field-row">
          <label className="field"><span>{l.from}</span><input type="date" value={f.start} onChange={(e) => set("start", e.target.value)} /></label>
          <label className="field"><span>{l.until}</span><input type="date" value={f.end} onChange={(e) => set("end", e.target.value)} /><small className="muted">{l.untilHint}</small></label>
        </div>
        {msg && <div className={"upload-result " + (msg.ok ? "ok" : "err")}>{msg.text}</div>}
        <div className="modal-foot">
          <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>{l.cancel}</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? l.saving : l.save}</button>
        </div>
      </form>
    </div>
  );
}
