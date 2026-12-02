// Emails an issued handover pack to the customer using Resend (needs a verified sending domain).
// Secrets: RESEND_API_KEY, FROM_EMAIL (e.g. "Motorwise Hereford <documents@yourdomain.co.uk>").
import { createClient } from "npm:@supabase/supabase-js@2";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const b64 = (buf: ArrayBuffer) => { let s = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
Deno.serve(async (req) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Only signed-in team members may send.
  const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: ok } = await user.rpc("is_team"); if (!ok) return new Response("not allowed", { status: 403, headers: cors });
  const { issue_id } = await req.json();
  const { data: issue } = await admin.from("issues").select("data").eq("id", issue_id).single();
  const i = issue!.data; if (!i.recipient) return new Response("no recipient email", { status: 400, headers: cors });
  const { data: st } = await admin.from("settings").select("data").limit(1).single();
  const attachments = [];
  for (const f of i.files) { const { data } = await admin.storage.from("private").download(f.path); attachments.push({ filename: f.name, content: b64(await data!.arrayBuffer()) }); }
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("FROM_EMAIL"), to: [i.recipient], reply_to: st?.data?.email, subject: `Your documents: ${i.number}`,
      text: `Hello,\n\nAttached are the documents for your vehicle purchase (${i.number}): the full handover pack and each document separately.\n\nAny questions, call ${st?.data?.phone ?? ""} or reply to this email.\n\n${st?.data?.trading_name ?? ""}`, attachments }) });
  if (!r.ok) return new Response(await r.text(), { status: 502, headers: cors });
  return new Response(JSON.stringify({ sent: true }), { headers: { ...cors, "Content-Type": "application/json" } });
});
