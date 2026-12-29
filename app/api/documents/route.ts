import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export const runtime = "nodejs";

// Saves what the user confirmed from a letter or memo, and undoes a saved one. The file itself is never sent here:
// the browser reads it. The key stays on the server; Supabase checks it in save_document / undo_document.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const date = (v: unknown, what: string, optional = false) => {
  const s = str(v, 10);
  if (!s && optional) return "";
  if (!DATE.test(s) || Number.isNaN(Date.parse(s))) throw new Error(`Check the ${what}.`);
  return s;
};
const num = (v: unknown, what: string) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Check the ${what}.`);
  return n;
};

function change(c: any) {
  const tenant_id = Number(c?.tenant_id);
  if (!tenant_id) throw new Error("Choose a tenant.");
  if (c.kind === "date") {
    if (!["opening", "start", "end"].includes(c.field)) throw new Error("Unknown date.");
    return { kind: "date", tenant_id, field: c.field, value: date(c.value, "date") };
  }
  if (c.kind === "relief") {
    return {
      kind: "relief", tenant_id, type: str(c.type, 40), applies_to: str(c.applies_to, 40), description: str(c.description), scheme_details: str(c.scheme_details),
      amount: num(c.amount, "monthly amount"), start: date(c.start, "start date"), end: date(c.end, "end date", true),
      replace: Array.isArray(c.replace) ? c.replace.map(Number).filter(Boolean) : [],
    };
  }
  if (c.kind === "terms") {
    const pct = num(c.pct, "share of sales"), min_rent = num(c.min_rent, "minimum rent");
    if (pct == null && min_rent == null) throw new Error("Fill in the share of sales or the minimum rent.");
    if (pct != null && pct > 100) throw new Error("Check the share of sales.");
    return { kind: "terms", tenant_id, start: date(c.start, "start date"), end: date(c.end, "end date"), pct, min_rent };
  }
  throw new Error("Unknown change.");
}

export async function POST(req: Request) {
  const token = process.env.UPLOAD_TOKEN;
  if (!token) return NextResponse.json({ error: "Saving is not set up on this deployment (UPLOAD_TOKEN missing)." }, { status: 500 });
  let doc, changes;
  try {
    const b = await req.json();
    doc = {
      file_name: str(b.doc?.file_name, 300), sha: str(b.doc?.sha, 64), doc_type: str(b.doc?.doc_type, 40) || "other", doc_no: str(b.doc?.doc_no, 80),
      doc_date: date(b.doc?.doc_date, "document date", true), tenants: str(b.doc?.tenants, 500), summary: str(b.doc?.summary),
    };
    if (!Array.isArray(b.changes) || b.changes.length > 60) throw new Error("Nothing to save.");
    changes = b.changes.map(change);
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
  const { data, error } = await supabase.rpc("save_document", { p_token: token, p_doc: doc, p_changes: changes });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data });
}

export async function DELETE(req: Request) {
  const token = process.env.UPLOAD_TOKEN;
  if (!token) return NextResponse.json({ error: "Saving is not set up on this deployment (UPLOAD_TOKEN missing)." }, { status: 500 });
  const id = Number((await req.json().catch(() => ({})))?.id);
  if (!id) return NextResponse.json({ error: "Unknown document." }, { status: 400 });
  const { error } = await supabase.rpc("undo_document", { p_token: token, p_id: id });
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  return NextResponse.json({ id });
}
