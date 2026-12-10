// Pricing engine. Pure functions, so every number on screen can show its working.
//   Comparables (similar cars for sale) in  ->  market price for THIS car, recommended fixed price,
//   floor price, profit at each price, and a days-on-sale price ladder out.
// Nothing here guesses a market price without comparables: with none, it prices from cost + target margin and says so.

export const PRICING_DEFAULTS = {
  target_margin: 1000,      // profit we aim for per car (£)
  min_margin: 400,          // never price below cost + this (£), the floor
  ending: "45/95",          // price endings: "95" (x95 only), "45/95" (x45 or x95), "none"
  snap_bands: true,         // drop just under search-filter bands (e.g. £2,045 -> £1,995)
  band: 500,                // search sites filter in £500 steps at this price level
  launch_pctl: 65,          // where a fresh car is launched within the market (0 = cheapest, 100 = dearest)
  private_uplift_pct: 10,   // private-seller ads are cheaper than dealer ads: lift them to a dealer price
  year_pct: 6,              // value change per year of age (%)
  mile_pct_per_10k: 3,      // value change per 10,000 miles (%)
  ladder: [                 // price drops, counted from the day the car went on sale
    { day: 14, pct: 3 },
    { day: 28, pct: 6 },
    { day: 42, pct: 10 },
    { day: 60, floor: true },
  ],
  trade_out_day: 75,        // after this many days on sale, flag it to trade out or send to auction
  auto: true,               // apply due price drops automatically
  mot_months: 3,            // MOT ending within this many months: put a fresh MOT on it before sale
  mot_cost: 55,             // what a fresh MOT costs us (£), for the profit maths
  price_includes: "A full valet", // only list what really comes with every car (add the warranty once it is set up)
};

export function pricingSettings(settings) {
  const p = { ...PRICING_DEFAULTS, ...((settings && settings.pricing) || {}) };
  p.ladder = (Array.isArray(p.ladder) && p.ladder.length ? p.ladder : PRICING_DEFAULTS.ladder).map(s => ({ day: Number(s.day) || 0, pct: Number(s.pct) || 0, floor: !!s.floor })).sort((a, b) => a.day - b.day);
  for (const k of ["target_margin", "min_margin", "band", "launch_pctl", "private_uplift_pct", "year_pct", "mile_pct_per_10k", "trade_out_day", "mot_months", "mot_cost"]) { const n = Number(p[k]); p[k] = isFinite(n) && p[k] !== "" && p[k] != null ? n : PRICING_DEFAULTS[k]; }
  return p;
}

const r0 = n => Math.round(n);
const num = v => (v === "" || v == null || isNaN(Number(v))) ? null : Number(v);
const DAY = 864e5;
export const isoDay = d => new Date(d).toISOString().slice(0, 10);
export const addDays = (iso, n) => isoDay(new Date(iso + "T12:00").getTime() + n * DAY);
export const daysSince = (iso, today = isoDay(Date.now())) => iso ? Math.max(0, Math.round((new Date(today + "T12:00") - new Date(String(iso).slice(0, 10) + "T12:00")) / DAY)) : 0;

export function pctl(sorted, p) {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const i = (sorted.length - 1) * p / 100, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

// Shop-window prices: £1,812 -> £1,795, £1,850 -> £1,845, and drop under a search band (£2,045 -> £1,995).
export function shopPrice(x, ps = PRICING_DEFAULTS, dir = "down") {
  if (!x || x <= 0) return 0;
  let p;
  if (ps.ending === "95") p = dir === "up" ? Math.ceil((x + 5) / 100) * 100 - 5 : Math.floor((x + 5) / 100) * 100 - 5;
  else if (ps.ending === "45/95") p = dir === "up" ? Math.ceil((x + 5) / 50) * 50 - 5 : dir === "near" ? Math.round((x + 5) / 50) * 50 - 5 : Math.floor((x + 5) / 50) * 50 - 5;
  else p = dir === "up" ? Math.ceil(x / 10) * 10 : Math.round(x / 10) * 10;
  if (ps.snap_bands && ps.band > 0 && dir !== "up") {
    const edge = Math.floor(p / ps.band) * ps.band;
    if (edge > 0 && p >= edge && p - edge < ps.band * 0.1) p = edge - 5;
  }
  return Math.max(0, p);
}

// Turn pasted ad text into comparables. Each price (£1,490) starts a new car; year and mileage near it are attached.
export function parseComps(text) {
  const out = []; let cur = null;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const pm = line.match(/£\s?(\d{1,3}(?:,\d{3})+|\d{3,6})(?!\s*(?:p\/?m|per|a month|\/mo))/i);
    if (pm) { cur = { price: Number(pm[1].replace(/,/g, "")), source: "", seller: "dealer" }; out.push(cur); }
    if (!cur) continue;
    const mm = line.match(/(\d{1,3}(?:,\d{3})+|\d{2,6})(\s*k)?\s*(?:miles|mi\b|mls)/i) || line.match(/(\d{2,3})(\s*k)\b(?!\s*£)/i);
    if (mm && !cur.mileage) { let m = Number(mm[1].replace(/,/g, "")); if (mm[2]) m *= 1000; if (m > 500 && m < 400000) cur.mileage = m; }
    const ym = line.match(/\b(19[89]\d|20[0-3]\d)\b/); if (ym && !cur.year) cur.year = Number(ym[1]);
    if (/private/i.test(line)) cur.seller = "private";
    const um = line.match(/https?:\/\/\S+/); if (um && !cur.url) { cur.url = um[0]; cur.source = sourceOf(um[0]); }
    for (const s of ["Autotrader", "eBay", "Gumtree", "Facebook", "Marketplace", "CarGurus", "Motors"]) if (!cur.source && new RegExp(s, "i").test(line)) cur.source = s === "Marketplace" ? "Facebook" : s;
  }
  return out.filter(c => c.price >= 200 && c.price <= 200000);
}
const sourceOf = u => /autotrader/i.test(u) ? "Autotrader" : /ebay/i.test(u) ? "eBay" : /gumtree/i.test(u) ? "Gumtree" : /facebook/i.test(u) ? "Facebook" : /cargurus/i.test(u) ? "CarGurus" : /motors\.co/i.test(u) ? "Motors" : "Web";

// One comparable, adjusted to what it would be worth if it were exactly our car's year and mileage, sold by a dealer.
export function adjustComp(comp, car, ps = PRICING_DEFAULTS) {
  let p = Number(comp.price) || 0; const lines = [];
  if (comp.seller === "private" && ps.private_uplift_pct) { const u = p * ps.private_uplift_pct / 100; p += u; lines.push(["Private seller, lifted to a dealer price", u]); }
  const cy = num(comp.year), y = num(car.year);
  if (cy && y && cy !== y) { const u = p * ps.year_pct / 100 * (y - cy); p += u; lines.push([`Ours is ${Math.abs(y - cy)} year${Math.abs(y - cy) > 1 ? "s" : ""} ${y > cy ? "newer" : "older"}`, u]); }
  const cm = num(comp.mileage), m = num(car.mileage);
  if (cm && m && Math.abs(cm - m) >= 2000) { const steps = Math.max(-8, Math.min(8, (cm - m) / 10000)); const u = p * ps.mile_pct_per_10k / 100 * steps; p += u; lines.push([`Ours has ${Math.abs(cm - m).toLocaleString("en-GB")} ${m < cm ? "fewer" : "more"} miles`, u]); }
  return { ...comp, adjusted: r0(p), lines: lines.map(([k, v]) => [k, r0(v)]) };
}

// What makes OUR car worth more or less than a typical one: MOT left, keys, history, known faults.
export function carModifiers(car, today = isoDay(Date.now())) {
  const out = [];
  if (car.mot_expiry) {
    const months = (new Date(car.mot_expiry) - new Date(today)) / (30.4 * DAY);
    if (months >= 10) out.push(["Long MOT (10+ months)", 3]);
    else if (months < 0) out.push(["MOT has expired", -10]);
    else if (months < 3) out.push(["Short MOT (under 3 months)", -5]);
  }
  const k = num(car.keys); if (k === 1) out.push(["Only 1 key", -2]);
  const sh = String(car.service_history || "").toLowerCase();
  if (/^full/.test(sh)) out.push(["Full service history", 3]); else if (/^none/.test(sh)) out.push(["No service history", -3]);
  const faults = String(car.known_faults || "").split(/\r?\n|;/).map(s => s.trim()).filter(Boolean).length;
  if (faults) out.push([`${faults} known fault${faults > 1 ? "s" : ""} listed`, -Math.min(5, faults)]);
  return out;
}

// The full picture for one car. cost = purchase + preparation costs so far.
export function priceCar(car, cost, settings, today = isoDay(Date.now())) {
  const ps = pricingSettings(settings);
  const comps = (Array.isArray(car.comps) ? car.comps : []).filter(c => Number(c.price) > 0).map(c => adjustComp(c, car, ps));
  const vals = comps.map(c => c.adjusted).sort((a, b) => a - b);
  const mods = carModifiers(car, today); const modPct = mods.reduce((t, [, v]) => t + v, 0);
  const k = 1 + modPct / 100;
  const hasMarket = vals.length >= 3;
  const market = vals.length ? { count: vals.length, low: r0(pctl(vals, 25) * k), mid: r0(pctl(vals, 50) * k), high: r0(pctl(vals, 75) * k), min: r0(vals[0] * k), max: r0(vals[vals.length - 1] * k) } : null;
  const floorRaw = cost > 0 ? cost + ps.min_margin : 0;
  const floor = floorRaw ? shopPrice(floorRaw, ps, "up") : 0;
  const wanted = cost > 0 ? cost + ps.target_margin : 0;
  let basis, raw;
  if (market && hasMarket) { raw = pctl(vals, ps.launch_pctl) * k; basis = "market"; }
  else if (market) { raw = pctl(vals, 50) * k; basis = "thin"; }
  else { raw = wanted; basis = "cost"; }
  let rec = shopPrice(raw, ps, "near");
  if (floor && rec < floor) rec = floor;
  const asking = num(car.asking_price) || 0;
  const position = market && asking ? positionOf(asking, market) : null;
  const options = market ? [
    ["Quick sale", shopPrice(market.low, ps), "Bottom quarter of the market. Should go fastest."],
    ["Market price", shopPrice(market.mid, ps, "near"), "Middle of the market."],
    ["Launch price", rec, `Where a fresh car starts (${ps.launch_pctl}% up the market). Room to drop on the ladder.`],
    ["Top of market", shopPrice(market.high, ps), "Top quarter. Only with great photos, long MOT and good history."],
  ].map(([label, price, note]) => ({ label, price, note, profit: cost ? r0(price - cost) : null, belowFloor: !!floor && price < floor })) : [];
  return { ps, comps, market, mods, modPct, basis, rec, floor, wanted: wanted ? shopPrice(wanted, ps, "near") : 0, cost, asking, profitAtAsking: asking && cost ? r0(asking - cost) : null, profitAtRec: cost ? r0(rec - cost) : null, position, options };
}

export function positionOf(price, m) {
  if (price < m.low) return { key: "under", label: "Cheaper than most", tone: "amber" };
  if (price <= m.mid) return { key: "sharp", label: "Sharp, below the middle", tone: "ok" };
  if (price <= m.high) return { key: "upper", label: "Upper half of the market", tone: "ok" };
  return { key: "over", label: "Dearer than most", tone: "red" };
}

// When the car went on sale (the ladder counts from here).
export const onSaleFrom = car => (car.price_launch_at || car.published_at || car.purchase_date || car.created_at || "").slice(0, 10) || null;

// The price ladder for a car: each step's date and price, never below the floor.
// The last step ("floor") is the quick-sale price: the bottom quarter of the market, or 15% off launch with no market data,
// and never below cost + minimum margin.
export function ladder(car, pr, settings, today = isoDay(Date.now())) {
  const ps = pricingSettings(settings);
  const floor = pr && pr.floor || 0;
  const launch = num(car.price_launch) || num(car.asking_price) || 0;
  const quick = pr && pr.market ? shopPrice(pr.market.low, ps) : shopPrice(launch * 0.85, ps);
  const from = onSaleFrom(car);
  const onSale = from ? daysSince(from, today) : 0;
  let prev = launch;
  const steps = ps.ladder.map((st, i) => {
    let price = st.floor ? quick : shopPrice(launch * (1 - st.pct / 100), ps);
    if (floor && price < floor) price = floor;
    if (price > prev) price = prev; // a later step is never dearer than an earlier one
    prev = price;
    return { i, day: st.day, date: from ? addDays(from, st.day) : null, price, floor: !!floor && price === floor, label: st.floor ? "Quick-sale price" : `−${st.pct}%` };
  });
  const applied = num(car.price_step) ?? -1;
  const dueIdx = steps.reduce((t, s) => s.day <= onSale ? s.i : t, -1);
  const asking = num(car.asking_price) || 0;
  const due = car.status === "available" && dueIdx > applied && steps[dueIdx] && steps[dueIdx].price < asking ? steps[dueIdx] : null;
  const next = steps.find(s => s.i > Math.max(applied, dueIdx) && s.price < (due ? due.price : asking)) || null;
  const tradeOut = onSale >= ps.trade_out_day;
  return { launch, from, onSale, steps, applied, dueIdx, due, next, tradeOut };
}

// Search links for checking the market by hand, pre-filled with the car.
export function searchLinks(car, postcode = "HR2 6RQ") {
  const y = num(car.year), m = num(car.mileage);
  const q = [car.make, car.model].filter(Boolean).join(" ");
  const enc = encodeURIComponent;
  const at = new URLSearchParams({ make: car.make || "", model: car.model || "", postcode, sort: "relevance" });
  if (y) { at.set("year-from", y - 1); at.set("year-to", y + 1); }
  if (m) { at.set("minimum-mileage", Math.max(0, Math.floor((m - 25000) / 1000) * 1000)); at.set("maximum-mileage", Math.ceil((m + 25000) / 1000) * 1000); }
  if (car.fuel) at.set("fuel-type", car.fuel);
  if (car.gearbox) at.set("transmission", car.gearbox);
  return [
    ["Autotrader", `https://www.autotrader.co.uk/car-search?${at}`],
    ["eBay", `https://www.ebay.co.uk/sch/9801/i.html?_nkw=${enc([q, y].filter(Boolean).join(" "))}&LH_ItemCondition=3000`],
    ["Gumtree", `https://www.gumtree.com/search?search_category=cars&q=${enc([q, y].filter(Boolean).join(" "))}`],
    ["Facebook", `https://www.facebook.com/marketplace/hereford/search?query=${enc([q, y].filter(Boolean).join(" "))}`],
    ["CarGurus", `https://www.cargurus.co.uk/Cars/searchResults.action?searchType=keyword&keyword=${enc([y, q].filter(Boolean).join(" "))}`],
  ];
}

// Ladder text for the Admin box: "14:3, 28:6, 42:10, 60:floor" <-> array.
export const ladderToText = l => l.map(s => `${s.day}:${s.floor ? "floor" : s.pct}`).join(", ");
export function ladderFromText(t) {
  const out = String(t || "").split(/[,\n]/).map(x => x.trim()).filter(Boolean).map(x => { const [d, v] = x.split(/[:=]/).map(s => s.trim()); return /floor/i.test(v || "") ? { day: Number(d), floor: true } : { day: Number(d), pct: Number(String(v).replace("%", "")) }; }).filter(s => s.day > 0 && (s.floor || s.pct > 0 && s.pct < 60));
  return out.sort((a, b) => a.day - b.day);
}

// One plain verdict per car: is the price right, and what should we do about it?
// key: set | drop | aged | check | over | under | low | good
export function verdict(car, pr, ld) {
  const m = money0, ask = pr.asking;
  if (car.status === "sold" || car.status === "returned") return null;
  if (!ask) return { key: "set", tone: "amber", label: "No price set", advice: `Set a price. Recommended ${m(pr.rec)}${pr.basis === "cost" ? " (from cost: check the market first)" : ""}.`, action: { price: pr.rec, text: `Use ${m(pr.rec)}` } };
  if (ld && ld.due) { const mot = motState(car, { pricing: pr.ps }); return { key: "drop", tone: "red", label: "Price drop due", advice: `On sale ${ld.onSale} days with no buyer. Drop to ${m(ld.due.price)} (${ld.due.label}).${mot.needs ? ` Its ${mot.label.toLowerCase()}: a fresh MOT (about ${m(pr.ps.mot_cost)}) may sell it without dropping the price.` : ""}`, action: { drop: true, text: `Drop to ${m(ld.due.price)}` } }; }
  if (ld && ld.tradeOut && car.status === "available") return { key: "aged", tone: "red", label: "Not selling", advice: `On sale ${ld.onSale} days${pr.cost ? ` with ${m(pr.cost)} tied up` : ""}. Trade it out or send it to auction and buy something fresher.` };
  if (!pr.market) return { key: "check", tone: "amber", label: "Market not checked", advice: "Add 3 or more similar cars for sale so we know if the price is right." };
  if (pr.basis === "thin") return { key: "check", tone: "amber", label: "Market not checked", advice: `Only ${pr.market.count} similar car${pr.market.count > 1 ? "s" : ""} found. Add at least 3 before trusting the price check.` };
  const mid = pr.market.mid;
  if (ask > pr.market.high) return { key: "over", tone: "red", label: "Overpriced", advice: `Dearer than most similar cars (most are ${m(pr.market.low)} to ${m(pr.market.high)}). Expect it to sit. Try ${m(pr.rec)}.`, action: pr.rec < ask ? { price: pr.rec, text: `Use ${m(pr.rec)}` } : null };
  if (pr.rec - ask >= 75) return { key: "under", tone: "amber", label: "Could ask more", advice: `Cheaper than the market says. ${m(pr.rec)} would make ${m(pr.rec - ask)} more profit.`, action: { price: pr.rec, text: `Use ${m(pr.rec)}` } };
  if (pr.profitAtAsking != null && pr.profitAtAsking < pr.ps.min_margin) return { key: "low", tone: "amber", label: "Low profit", advice: `Only ${m(pr.profitAtAsking)} profit at this price. Check your costs, and buy cheaper next time.` };
  return { key: "good", tone: "ok", label: "Well priced", advice: `${ask <= mid ? "Sharp" : "In the upper half"} of the market${pr.profitAtAsking != null ? `, ${m(pr.profitAtAsking)} profit` : ""}.${ld && ld.next ? ` Next drop ${ld.next.date ? new Date(ld.next.date + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""} to ${m(ld.next.price)}.` : ""}` };
}
const money0 = n => "£" + Math.round(Number(n) || 0).toLocaleString("en-GB");
export const VERDICTS = [["drop", "Drop due"], ["over", "Overpriced"], ["aged", "Not selling"], ["set", "No price"], ["check", "Market not checked"], ["under", "Could ask more"], ["low", "Low profit"], ["good", "Well priced"]];

// The "was" price for the website. UK rules say a was-price must be a genuine price the car was actually
// on sale at for a fair length of time, and recently. So: the highest earlier price that was the asking
// price for at least `minDays` days, only shown for `showDays` after the price came down.
export function wasPrice(car, { minDays = 14, showDays = 60, today = isoDay(Date.now()) } = {}) {
  const now = Number(car.asking_price) || 0; if (!now) return null;
  const hist = (Array.isArray(car.price_history) ? car.price_history : []).filter(h => h && h.at && Number(h.to) > 0).sort((a, b) => a.at.localeCompare(b.at));
  const start = onSaleFrom(car); if (!start) return null;
  // Build the periods: [price, from, to]
  const periods = []; let price = Number(hist.length && hist[0].from) || Number(car.price_launch) || null, from = start;
  for (const h of hist) { const d = h.at.slice(0, 10); if (d < start) { price = Number(h.to); continue; } if (price) periods.push([price, from, d]); price = Number(h.to); from = d; }
  if (price) periods.push([price, from, today]);
  const last = [...hist].reverse().find(h => Number(h.from) > Number(h.to));
  if (!last || daysSince(last.at.slice(0, 10), today) > showDays) return null;
  const held = periods.filter(([p, a, b]) => p > now && daysSince(a, b) >= minDays).map(([p]) => p);
  if (!held.length) return null;
  return { was: Math.max(...held), since: last.at.slice(0, 10) };
}

// MOT state for a car: how long is left, and whether it needs a fresh MOT before it's sold.
export function motState(car, settings, today = isoDay(Date.now())) {
  const ps = pricingSettings(settings);
  if (!car.mot_expiry) return { key: "unknown", label: "MOT not checked", needs: false, months: null };
  const days = Math.round((new Date(car.mot_expiry + "T12:00") - new Date(today + "T12:00")) / DAY);
  const months = Math.round(days / 30.4 * 10) / 10;
  if (days < 0) return { key: "expired", label: "MOT expired", needs: true, days, months, tone: "red" };
  if (months < ps.mot_months) return { key: "short", label: `MOT ends in ${days} day${days === 1 ? "" : "s"}`, needs: true, days, months, tone: "amber" };
  return { key: "ok", label: `MOT ${months >= 10 ? "10+ months" : Math.round(months) + " months"} left`, needs: false, days, months, tone: "ok" };
}
