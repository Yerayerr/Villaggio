import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase = createClient(url ?? "http://localhost", key ?? "missing", {
  auth: { persistSession: false },
});

export const isConfigured = Boolean(url && key);
