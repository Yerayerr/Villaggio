import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { buildPayload } from "@/lib/ingest";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const token = process.env.UPLOAD_TOKEN;
    if (!token) return NextResponse.json({ error: "Uploads are not set up on this deployment (UPLOAD_TOKEN missing)." }, { status: 500 });
    const form = await req.formData();
    const occ = form.get("occupancy");
    const ren = form.get("renewal");
    const password = String(form.get("password") ?? "");
    if (!(occ instanceof File) || !(ren instanceof File)) return NextResponse.json({ error: "Choose both files: the occupancy database and the renewal database." }, { status: 400 });

    const { data: names, error: e1 } = await supabase.from("tenants").select("name");
    if (e1) throw new Error(e1.message);

    let payload;
    try {
      payload = await buildPayload(Buffer.from(await occ.arrayBuffer()), Buffer.from(await ren.arrayBuffer()), password, (names ?? []).map((n: any) => n.name));
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      if (/password|decrypt|encrypt/i.test(msg)) return NextResponse.json({ error: "The password didn't open one of the files." }, { status: 400 });
      return NextResponse.json({ error: `Couldn't read the files: ${msg}` }, { status: 400 });
    }

    const { data: id, error } = await supabase.rpc("ingest_snapshot", { p_token: token, p_payload: payload });
    if (error) throw new Error(error.message);
    return NextResponse.json({ id, report_date: payload.report_date, stores: payload.stores.length, rents: payload.rents.length, renewals: payload.renewals.length });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 500 });
  }
}
