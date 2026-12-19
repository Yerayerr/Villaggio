import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export const runtime = "nodejs";

// Adds, edits and deletes relief / special terms from the Relief page. The site is behind Vercel login,
// and the key stays on the server; Supabase checks it in add/update/delete_special_term.

function fields(b: any) {
  const tenantId = Number(b.tenant_id);
  const description = String(b.relief ?? "").trim();
  if (!tenantId) throw new Error("Choose a tenant.");
  if (!description) throw new Error("Describe the relief.");
  const amount = b.amount === "" || b.amount == null ? null : Number(String(b.amount).replace(/[^\d.-]/g, ""));
  return {
    p_tenant_id: tenantId,
    p_applies_to: ["rent", "service_charge", "both"].includes(b.applies_to) ? b.applies_to : "rent",
    p_type: String(b.type ?? "rent_relief"),
    p_scheme_details: String(b.scheme ?? "").trim() || null,
    p_description: description,
    p_monthly_impact: amount != null && isFinite(amount) ? amount : null,
    p_start: b.start || null,
    p_end: b.end || null,
  };
}

async function run(fn: string, args: (token: string) => Record<string, unknown>) {
  try {
    const token = process.env.UPLOAD_TOKEN;
    if (!token) return NextResponse.json({ error: "Saving is not set up on this deployment (UPLOAD_TOKEN missing)." }, { status: 500 });
    const { data, error } = await supabase.rpc(fn, args(token));
    if (error) throw new Error(error.message);
    return NextResponse.json({ id: data });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}

export async function POST(req: Request) {
  const b = await req.json();
  return run("add_special_term", (token) => ({ p_token: token, ...fields(b) }));
}

export async function PATCH(req: Request) {
  const b = await req.json();
  return run("update_special_term", (token) => {
    if (!Number(b.id)) throw new Error("Missing entry id.");
    return { p_token: token, p_id: Number(b.id), ...fields(b) };
  });
}

export async function DELETE(req: Request) {
  const b = await req.json();
  return run("delete_special_term", (token) => {
    if (!Number(b.id)) throw new Error("Missing entry id.");
    return { p_token: token, p_id: Number(b.id) };
  });
}
