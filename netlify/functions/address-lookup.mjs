// Postcode → address lookup for Motorwise Desk documents (customer address on invoices, sale packs, delivery).
// POST { postcode } with "Authorization: Bearer <GitHub token>" (the Desk sends the signed-in user's token).
// Full house-by-house addresses need a paid lookup key. Set ONE of these in Netlify > Project configuration >
// Environment variables (never in this repo):
//   GETADDRESS_API_KEY      getAddress.io  (returns every address at the postcode)
//   IDEAL_POSTCODES_API_KEY Ideal Postcodes (returns every address at the postcode)
// With no key it still works using the free postcodes.io service: it checks the postcode, tidies it
// (hr26rq → HR2 6RQ) and fills in the town and county; you type the house number and street.
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const env = k => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
const clean = a => a.map(s => String(s || "").trim()).filter(Boolean);

async function signedInUser(req) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const r = await fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${token}`, "User-Agent": "motorwise-desk" } });
  if (!r.ok) return null;
  const u = await r.json();
  const allowed = (env("DESK_GITHUB_USERS") || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.includes(String(u.login).toLowerCase())) return u.login;
  const books = env("DESK_BOOKS_REPO") || "Jay3262/motorwise-books";
  const b = await fetch(`https://api.github.com/repos/${books}`, { headers: { Authorization: `Bearer ${token}`, "User-Agent": "motorwise-desk" } });
  return b.ok ? u.login : null;
}

async function getAddress(pc, key) {
  const r = await fetch(`https://api.getAddress.io/find/${encodeURIComponent(pc)}?api-key=${encodeURIComponent(key)}&expand=true`);
  if (r.status === 404) return { addresses: [] };
  if (!r.ok) throw new Error(`Address lookup failed (${r.status})`);
  const d = await r.json();
  return { addresses: (d.addresses || []).map(a => clean([a.line_1, a.line_2, a.line_3, a.line_4, a.locality, a.town_or_city, a.county])) };
}
async function idealPostcodes(pc, key) {
  const r = await fetch(`https://api.ideal-postcodes.co.uk/v1/postcodes/${encodeURIComponent(pc)}?api_key=${encodeURIComponent(key)}`);
  if (r.status === 404) return { addresses: [] };
  if (!r.ok) throw new Error(`Address lookup failed (${r.status})`);
  const d = await r.json();
  return { addresses: (d.result || []).map(a => clean([a.line_1, a.line_2, a.line_3, a.dependant_locality, a.post_town, a.county])) };
}

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const user = await signedInUser(req).catch(() => null);
  if (!user) return json(401, { error: "Sign in to the Desk to look up addresses" });
  const { postcode: raw } = await req.json().catch(() => ({}));
  const n = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(n)) return json(400, { error: "That doesn't look like a UK postcode" });
  const pc = n.slice(0, -3) + " " + n.slice(-3);

  const p = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(n)}`).catch(() => null);
  if (p && p.status === 404) return json(404, { error: `${pc} isn't a live postcode. Check it with the customer` });
  const info = p && p.ok ? (await p.json()).result : null;
  const out = { postcode: info?.postcode || pc, town: String(info?.admin_district || "").replace(/,\s*(County|City) of$/i, ""), county: info?.admin_county || "", addresses: [], full: false };

  try {
    const gk = env("GETADDRESS_API_KEY"), ik = env("IDEAL_POSTCODES_API_KEY");
    const r = gk ? await getAddress(n, gk) : ik ? await idealPostcodes(n, ik) : null;
    if (r) { out.addresses = r.addresses; out.full = true; }
  } catch (e) { out.warning = e.message; }
  return json(200, out);
};
