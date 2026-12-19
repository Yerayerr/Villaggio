"use client";
import { createContext, useContext, useState } from "react";
import { useRouter } from "next/navigation";

type Opt = { id: number; name: string; scheme: string; terms: string; active: boolean };
type L = {
  add: string; title: string; editTitle: string; edit: string; tenant: string; pick: string; appliesTo: string; type: string; scheme: string; schemePh: string; relief: string; reliefPh: string;
  amount: string; amountHint: string; from: string; until: string; untilHint: string; save: string; saving: string; saved: string; cancel: string;
  del: string; delConfirm: string; deleted: string; ended: string;
  applies: Record<string, string>; types: Record<string, string>;
};
/** an existing entry, as the edit button hands it to the form */
export type TermInput = {
  id: number; tenant_id: number; applies_to: string; type: string; scheme_details: string | null; description: string;
  monthly_impact: number | null; start_date: string | null; end_date: string | null;
};
type Form = { tenant_id: string; applies_to: string; type: string; scheme: string; relief: string; amount: string; start: string; end: string };

const Ctx = createContext<{ openAdd: () => void; openEdit: (t: TermInput) => void; l: L; flash: string | null } | null>(null);

/** Holds the one relief form of the Relief page: "+" opens it empty, each row's Edit opens it filled in. */
export function ReliefProvider({ tenants, l, today, children }: { tenants: Opt[]; l: L; today: string; children: React.ReactNode }) {
  const router = useRouter();
  const blank: Form = { tenant_id: "", applies_to: "rent", type: "rent_relief", scheme: "", relief: "", amount: "", start: today, end: "" };
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [f, setF] = useState<Form>(blank);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const set = (k: keyof Form, v: string) => setF((p) => ({ ...p, [k]: v }));

  const show = (id: number | null, form: Form) => { setEditId(id); setF(form); setErr(null); setArmed(false); setFlash(null); setOpen(true); };
  const openAdd = () => show(null, blank);
  const openEdit = (t: TermInput) => show(t.id, {
    tenant_id: String(t.tenant_id), applies_to: t.applies_to, type: t.type, scheme: t.scheme_details ?? "", relief: t.description,
    amount: t.monthly_impact == null ? "" : String(Math.round(t.monthly_impact)), start: t.start_date ?? "", end: t.end_date ?? "",
  });

  async function send(method: "POST" | "PATCH" | "DELETE", body: object, done: string) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/relief", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      setOpen(false);
      setFlash(done);
      router.refresh();
    } catch (e: any) {
      setErr(String(e.message ?? e));
    } finally {
      setBusy(false);
    }
  }
  const submit = (e: React.FormEvent) => { e.preventDefault(); send(editId ? "PATCH" : "POST", editId ? { id: editId, ...f } : f, l.saved); };
  const remove = () => (armed ? send("DELETE", { id: editId }, l.deleted) : setArmed(true));

  // adding offers trading tenants; editing also keeps the entry's own tenant if that lease has ended
  const choices = tenants.filter((t) => t.active || String(t.id) === f.tenant_id);

  return (
    <Ctx.Provider value={{ openAdd, openEdit, l, flash }}>
      {children}
      {open && (
        <div className="modal-back" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <form className="card modal" onSubmit={submit}>
            <div className="card-head"><h3>{editId ? l.editTitle : l.title}</h3><button type="button" className="round-btn" onClick={() => setOpen(false)} aria-label={l.cancel}>×</button></div>
            <label className="field">
              <span>{l.tenant}</span>
              <select required value={f.tenant_id} onChange={(e) => { const t = tenants.find((x) => String(x.id) === e.target.value); setF((p) => ({ ...p, tenant_id: e.target.value, scheme: p.scheme || (t ? `${t.scheme}${t.terms ? `: ${t.terms}` : ""}` : "") })); }}>
                <option value="">{l.pick}</option>
                {choices.map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? "" : ` (${l.ended})`}</option>)}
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
            {err && <div className="upload-result err">{err}</div>}
            <div className="modal-foot">
              {editId && <button type="button" className={"btn " + (armed ? "btn-danger" : "btn-outline btn-danger-outline")} disabled={busy} onClick={remove}>{armed ? l.delConfirm : l.del}</button>}
              <span className="modal-spacer" />
              <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>{l.cancel}</button>
              <button className="btn btn-primary" disabled={busy}>{busy ? l.saving : l.save}</button>
            </div>
          </form>
        </div>
      )}
    </Ctx.Provider>
  );
}

const useRelief = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("ReliefProvider missing");
  return c;
};

/** "+" button for a newly released relief document */
export function AddReliefButton() {
  const { openAdd, l, flash } = useRelief();
  return (
    <>
      {flash ? <span className="small up">{flash}</span> : null}
      <button className="btn btn-primary" onClick={openAdd}><span className="plus">+</span> {l.add}</button>
    </>
  );
}

/** Edit button on a row of the relief list */
export function EditReliefButton({ term }: { term: TermInput }) {
  const { openEdit, l } = useRelief();
  return <button className="btn-edit" onClick={() => openEdit(term)} title={l.edit} aria-label={l.edit}>✎ <span>{l.edit}</span></button>;
}
