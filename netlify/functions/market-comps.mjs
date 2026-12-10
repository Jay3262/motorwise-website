// Similar cars for sale, for the Desk's pricing. Uses eBay's official Browse API (no scraping).
// POST { make, model, year, mileage, fuel, gearbox } with "Authorization: Bearer <GitHub token>".
// Set in Netlify > Project configuration > Environment variables:
//   EBAY_CLIENT_ID, EBAY_CLIENT_SECRET   from developer.ebay.com > My Account > Application keys (Production keyset)
// Returns { comps: [{ price, year, mileage, seller, source, url, title }], searched, found }.
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const env = k => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];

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

let cached = { token: null, until: 0 };
async function ebayToken() {
  if (cached.token && Date.now() < cached.until) return cached.token;
  const id = env("EBAY_CLIENT_ID"), secret = env("EBAY_CLIENT_SECRET");
  if (!id || !secret) return null;
  const r = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64") },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "https://api.ebay.com/oauth/api_scope" }),
  });
  if (!r.ok) throw new Error(`eBay sign-in failed (${r.status}). Check the eBay keys in Netlify.`);
  const j = await r.json();
  cached = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 7200) * 1000 - 60000 };
  return cached.token;
}

const BAD = /\b(spares|repair|non[- ]?runner|breaking|parts only|cat\s?[sndc]\b|category [sndc]|salvage|damaged|project|swap|px wanted only|no mot)\b/i;
const num = v => { const n = Number(String(v || "").replace(/[^\d.]/g, "")); return isFinite(n) && n > 0 ? n : null; };
const yearIn = t => { const m = String(t || "").match(/\b(19[89]\d|20[0-3]\d)\b/); return m ? Number(m[1]) : null; };
const milesIn = t => { const m = String(t || "").match(/(\d{1,3}(?:,\d{3})+|\d{2,6})\s*(k)?\s*(?:miles|mi\b|mls)/i) || String(t || "").match(/\b(\d{2,3})\s*k\b/i); if (!m) return null; let v = Number(m[1].replace(/,/g, "")); if (m[2] || /k/i.test(m[0]) && v < 1000) v *= 1000; return v > 500 && v < 400000 ? v : null; };
const aspect = (it, names) => { for (const a of it.localizedAspects || []) if (names.some(n => a.name.toLowerCase() === n)) return a.value; return null; };

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const user = await signedInUser(req).catch(() => null);
  if (!user) return json(401, { error: "Sign in to the Desk to check the market" });
  const car = await req.json().catch(() => ({}));
  const make = String(car.make || "").trim(), model = String(car.model || "").trim();
  if (!make || !model) return json(400, { error: "The car needs a make and model first" });
  const year = Number(car.year) || null, miles = Number(car.mileage) || null;

  let token;
  try { token = await ebayToken(); } catch (e) { return json(502, { error: e.message }); }
  if (!token) return json(501, { error: "Automatic market check isn't switched on yet. Add EBAY_CLIENT_ID and EBAY_CLIENT_SECRET in Netlify." });
  const H = { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": "EBAY_GB", "Accept-Language": "en-GB" };

  // 9801 = Cars, Motorcycles & Vehicles > Cars on eBay UK. Fixed-price and offer listings only (auctions aren't asking prices).
  const q = [make, model, year].filter(Boolean).join(" ");
  const params = new URLSearchParams({ q, category_ids: "9801", limit: "60", filter: "price:[250..60000],priceCurrency:GBP,buyingOptions:{FIXED_PRICE|BEST_OFFER}" });
  let r = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params}`, { headers: H });
  if (r.status === 403) return json(403, { error: "eBay hasn't given these keys access to live listings yet. Apply for Browse API access at developer.ebay.com, or paste ads by hand for now." });
  if (!r.ok) return json(502, { error: `eBay search failed (${r.status})` });
  let items = (await r.json()).itemSummaries || [];
  // Widen to make + model only if the year search finds too little.
  if (items.length < 6 && year) {
    params.set("q", `${make} ${model}`);
    r = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params}`, { headers: H });
    if (r.ok) items = (await r.json()).itemSummaries || [];
  }
  const modelWord = model.toLowerCase().split(/\s+/)[0];
  const cands = items.filter(it => it.price && !BAD.test(it.title || "") && (it.title || "").toLowerCase().includes(modelWord))
    .map(it => ({ id: it.itemId, title: it.title, price: num(it.price.value), url: it.itemWebUrl, year: yearIn(it.title), mileage: milesIn(it.title) }))
    .filter(c => c.price)
    .sort((a, b) => (year ? Math.abs((a.year || year + 3) - year) - Math.abs((b.year || year + 3) - year) : 0))
    .slice(0, 16);

  // Item details give the real year, mileage and whether it's a trader.
  const detailed = await Promise.all(cands.map(async c => {
    try {
      const d = await fetch(`https://api.ebay.com/buy/browse/v1/item/${encodeURIComponent(c.id)}`, { headers: H });
      if (!d.ok) return c;
      const it = await d.json();
      const y = num(aspect(it, ["year", "model year", "year of manufacture"])); const m = num(aspect(it, ["mileage"]));
      const desc = `${it.shortDescription || ""} ${it.subtitle || ""}`;
      const fuel = String(aspect(it, ["fuel", "fuel type"]) || "").toLowerCase();
      const wrongFuel = !!(car.fuel && fuel && !fuel.includes(String(car.fuel).toLowerCase().slice(0, 4)));
      return { ...c, wrongFuel, year: y && y > 1980 && y < 2040 ? y : c.year, mileage: m && m > 100 ? m : (c.mileage || milesIn(desc)), seller: it.seller?.sellerAccountType === "BUSINESS" ? "dealer" : it.seller?.sellerAccountType === "INDIVIDUAL" ? "private" : "dealer", bad: BAD.test(desc) };
    } catch { return c; }
  }));

  const comps = detailed.filter(c => !c.bad && !c.wrongFuel && c.price)
    .filter(c => !year || !c.year || Math.abs(c.year - year) <= 2)
    .filter(c => !miles || !c.mileage || Math.abs(c.mileage - miles) <= 60000)
    .map(c => ({ price: c.price, year: c.year || null, mileage: c.mileage || null, seller: c.seller || "dealer", source: "eBay", url: c.url, title: c.title, auto: true }))
    .slice(0, 10);
  return json(200, { comps, searched: q, found: items.length });
};
