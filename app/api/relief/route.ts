import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export const runtime = "nodejs";

/** Saves a relief document entered on the Relief page. The site is behind Vercel login, and the key stays on the server. */
export async function POST(req: Request) {
  try {
    const token = process.env.UPLOAD_TOKEN;
    if (!token) return NextResponse.json({ error: "Saving is not set up on this deployment (UPLOAD_TOKEN missing)." }, { status: 500 });
    const b = await req.json();
    const tenantId = Number(b.tenant_id);
    const description = String(b.relief ?? "").trim();
    if (!tenantId) return NextResponse.json({ error: "Choose a tenant." }, { status: 400 });
    if (!description) return NextResponse.json({ error: "Describe the relief." }, { status: 400 });
    const amount = b.amount === "" || b.amount == null ? null : Number(String(b.amount).replace(/[^\d.-]/g, ""));
    const { data, error } = await supabase.rpc("add_special_term", {
      p_token: token,
      p_tenant_id: tenantId,
      p_applies_to: ["rent", "service_charge", "both"].includes(b.applies_to) ? b.applies_to : "rent",
      p_type: String(b.type ?? "rent_relief"),
      p_scheme_details: String(b.scheme ?? "").trim() || null,
      p_description: description,
      p_monthly_impact: amount != null && isFinite(amount) ? amount : null,
      p_start: b.start || null,
      p_end: b.end || null,
    });
    if (error) throw new Error(error.message);
    return NextResponse.json({ id: data });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 500 });
  }
}
