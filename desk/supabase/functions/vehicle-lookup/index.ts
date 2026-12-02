// Optional: looks up make, colour, fuel, year and MOT expiry from the DVLA Vehicle Enquiry Service.
// Secret: DVLA_API_KEY (apply free at the DVLA Vehicle Enquiry Service API page).
import { createClient } from "npm:@supabase/supabase-js@2";
Deno.serve(async (req) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: ok } = await user.rpc("is_team"); if (!ok) return new Response("not allowed", { status: 403, headers: cors });
  const { reg } = await req.json();
  const r = await fetch("https://driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles", { method: "POST", headers: { "x-api-key": Deno.env.get("DVLA_API_KEY")!, "Content-Type": "application/json" }, body: JSON.stringify({ registrationNumber: String(reg).replace(/\s/g, "").toUpperCase() }) });
  return new Response(await r.text(), { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
});
