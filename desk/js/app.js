import { CONFIG, BUSINESS_DEFAULTS } from "./config.js";
import { GitHubStore } from "./github.js";
import { LocalStore, SupaStore, isLiveConfigured, seedSample, TEMPLATE_DEFAULTS, uid, nowIso } from "./data.js";
import { esc, money, money2, todayISO, fmtDate, fmtDay, fmtTime, fmtDT, localDT, endOfToday, plateFmt, telHref, waHref, I, toast, sheet, formData, saveOrShare, resizeImage, signaturePad, downloadText, csv } from "./ui.js";
import { carFigures, summary, forecast, avgDaysToSell, ageDays, IN_TYPES, monthly, monthLabel, stockValuation, projection, sorStatement, soldRows } from "./calc.js";
import { buildPdf, sha256, DOCS, WARRANTY_PLANS, wKey, wPlan, wPrice, hasW } from "./pdf.js";
import { writeUp, publishCar, importFromSite, longDate, nextStockId } from "./website.js";
import { priceCar, ladder, onSaleFrom, verdict, VERDICTS, motState, pricingSettings, parseComps, searchLinks, shopPrice, positionOf, daysSince, ladderToText, ladderFromText } from "./pricing.js";

const S = { store: null, user: null, live: false, mode: "sample", settings: null, team: [] };
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const APP = document.getElementById("app");

const CAR_TABS = [["overview", "Overview"], ["price", "Price"], ["photos", "Photos"], ["advert", "Advert"], ["money", "Money"], ["details", "Details"]];
const CAR_STAGES = [["preparing", "Preparing"], ["available", "Available"], ["reserved", "Reserved"], ["sold", "Sold"], ["returned", "Returned to owner (SOR)"]];
const OUT = ["sold", "returned"];
const sorTag = c => c.sor ? `<span class="tag sor" title="Sale or return">SOR</span>` : "";
const LEAD_STAGES = [["new", "New"], ["replied", "Replied"], ["viewing_booked", "Viewing booked"], ["sold", "Sold"], ["closed", "Closed"]];
const SOURCES = ["Phone", "WhatsApp", "Facebook", "Marketplace", "Website", "Email", "Walk-up", "Other"];
const SLOTS = [["exterior", "Exterior"], ["interior", "Interior"], ["dashboard", "Dash / miles"], ["boot", "Boot"], ["damage", "Damage"]];
const EXPENSE_CATS = ["Valeting", "Repairs", "Parts", "MOT", "Tyres", "Fuel", "Advertising", "Transport", "Other"];
const OVERHEAD_CATS = ["Pitch rent", "Insurance", "Phone", "Advertising", "Software", "Accountant", "Other"];
const CHECKLIST = [
  { key: "inspected", label: "Customer has inspected the vehicle", short: "Vehicle inspected by buyer" },
  { key: "faults", label: "Faults and condition points explained", short: "Faults explained to buyer" },
  { key: "keys", label: "All keys handed over", short: "Keys handed over" },
  { key: "v5c", label: "Green new keeper slip (V5C/2) given to the customer", short: "New keeper slip (V5C/2) given" },
  { key: "dvla", label: "DVLA told the vehicle has been sold (done or booked for today)", short: "DVLA told of sale" },
  { key: "docs", label: "Service records and handbook handed over (if any)", short: "Service records/handbook given" },
  { key: "mot", label: "MOT expiry and history explained", short: "MOT date explained" },
  { key: "tax_ins", label: "Customer told to insure and tax before driving away", short: "Told to insure and tax first" },
];
const ACK = "I agree to buy the vehicle at this price and on the terms and conditions, which I have read. The faults and condition points listed were explained to me before I agreed to buy. I have inspected the vehicle and received it with the keys stated. This does not affect my statutory rights.";
const stageLabel = (list, k) => (list.find(x => x[0] === k) || [k, k])[1];
const nameOf = (email) => (S.team.find(t => t.email === email) || {}).name || (email ? email.split("@")[0] : "Unassigned");
const carTitle = c => c ? [c.year, c.make, c.model].filter(Boolean).join(" ") : "";
const isMe = (email) => email && S.user && email.toLowerCase() === S.user.email.toLowerCase();

/* ---------------- Boot ---------------- */
async function boot() {
  const gh = CONFIG.GITHUB && ((CONFIG.GITHUB.hosts || []).includes(location.hostname) || new URLSearchParams(location.search).has("github"));
  S.mode = isLiveConfigured() ? "supabase" : gh ? "github" : "sample";
  S.live = S.mode !== "sample";
  S.store = S.mode === "supabase" ? new SupaStore() : S.mode === "github" ? new GitHubStore(CONFIG.GITHUB) : new LocalStore("motorwise-desk-sample");
  try { await S.store.init(); } catch (e) { APP.innerHTML = `<div class="login"><div class="card"><h1>Can't connect</h1><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div></div>`; return; }
  if (!S.live) await seedSample(S.store);
  S.user = await S.store.user();
  // Only changes made on the OTHER phone refresh the screen by themselves; never while someone is typing, signing or in a sheet.
  S.store.onChange((t, remote) => { if (!remote) return; attachEsigns().catch(() => { }); clearTimeout(boot.t); boot.t = setTimeout(() => { if (!document.querySelector(".sheet,canvas.sig") && !document.activeElement?.matches("input,textarea,select")) render(); }, 400); });
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => { });
  window.addEventListener("hashchange", render);
  document.addEventListener("desk-save", e => paintSave(e.detail));
  if (S.mode === "github") document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible" && S.user && Date.now() - (S.store.loadedAt || 0) > 60000 && !document.querySelector(".sheet")) { if (await S.store.refresh()) render(); } });
  render();
}
function paintSave(d = { status: S.store.status || "saved" }) {
  const el = document.getElementById("savestate"); if (!el) return;
  const map = { saved: ["Saved", "ok"], pending: ["Saving…", ""], saving: ["Saving…", ""], error: ["Not saved yet, retrying", "bad"] };
  const [t, c] = map[d.status] || map.saved; el.textContent = t; el.className = "savestate " + c; el.title = d.error || "";
}

async function loadSettings() {
  let st = (await S.store.list("settings"))[0];
  if (!st) st = await S.store.insert("settings", { ...BUSINESS_DEFAULTS, ...(S.mode === "github" ? { team: [{ name: S.user.name === S.user.email ? "Jay" : S.user.name, email: S.user.email }], lookup_enabled: true } : {}) });
  S.settings = st;
  S.team = await S.store.team().catch(() => []);
  const tpls = await S.store.list("templates");
  for (const t of TEMPLATE_DEFAULTS) if (!tpls.some(x => x.key === t.key)) await S.store.insert("templates", { ...t, version: 1 });
  // Upgrade the terms to the current wording (needs approving again in Admin > Wording).
  const tNew = TEMPLATE_DEFAULTS.find(t => t.key === "tcs"), tOld = tpls.find(x => x.key === "tcs");
  if (tOld && (tOld.tver || 1) < tNew.tver) await S.store.update("templates", tOld.id, { body: tNew.body, title: tNew.title, tver: tNew.tver, status: "draft", version: (tOld.version || 1) + 1 });
}

async function audit(action, detail = {}) { try { await S.store.insert("audit", { action, by: S.user.email, at: nowIso(), ...detail }); } catch { } }

// Bring in any cars that are on the website but not yet in the Desk (first run, or cars added via /admin).
async function syncFromSite() {
  try {
    const [stock, mine] = await Promise.all([S.store.readSiteStock(), S.store.list("cars")]);
    const have = mine.map(c => c.stock_id).filter(Boolean);
    const missing = (stock.cars || []).filter(e => !have.includes(e.id));
    if (!missing.length) return;
    const bar = document.createElement("div"); bar.className = "syncbar"; bar.setAttribute("role", "status"); document.body.appendChild(bar);
    bar.textContent = `Bringing in ${missing.length} car${missing.length > 1 ? "s" : ""} from your website…`;
    const made = await importFromSite(S.store, CONFIG.GITHUB.siteUrl, m => bar.textContent = m, { skipIds: have });
    await S.store.flush(); bar.remove();
    toast(`${made.length} car${made.length > 1 ? "s" : ""} brought in from the website`); render();
  } catch (e) { document.querySelector(".syncbar")?.remove(); toast("Couldn't bring in website stock: " + e.message, true); S.synced = false; }
}

/* ---------------- Router ---------------- */
async function render() {
  if (!S.user) return renderLogin();
  await loadSettings();
  if (S.mode === "github" && !S.synced) { S.synced = true; syncFromSite(); }
  if (!S.laddered && S.live) { S.laddered = true; (S.mode === "github" ? refreshMot().catch(() => ({})).then(r => refreshMarket().catch(() => 0).then(n => n + (r.checked || 0))) : Promise.resolve(0)).then(m => runLadder().then(d => { if (m || d.length) render(); })).catch(e => console.warn(e)); }
  esignSync().catch(e => console.warn(e));
  if (!S.esignTimer) S.esignTimer = setInterval(() => { if (document.visibilityState === "visible") esignSync().then(n => { if (n) render(); }).catch(() => { }); }, 60000);
  const [r, a, b] = location.hash.replace(/^#/, "").split("/");
  const routes = { today, cars: stockDash, car, "car-new": carNew, leads, lead, "lead-new": leadNew, "viewing-new": viewingNew, viewing, money: moneyScreen, cash: cashScreen, planner: plannerScreen, marketing: marketingScreen, diary: diaryScreen, handover, admin, "money-car": moneyCar, customers, customer: customerPage, pricing: stockDash, documents: documentsScreen };
  const fn = routes[r] || today;
  try {
    const view = await fn(a, b);
    shell(view, r || "today");
  } catch (e) { console.error(e); shell({ title: "Something went wrong", html: `<div class="panel"><p>${esc(e.message)}</p><a class="btn" href="#today">Back to Today</a></div>` }, r); }
}

function shell(view, route) {
  const tab = { today: "today", cars: "cars", car: "cars", "car-new": "cars", "money-car": "money", leads: "customers", lead: "customers", "lead-new": "customers", "viewing-new": "customers", viewing: "customers", customers: "customers", customer: "customers", documents: "customers", money: "money", marketing: "marketing", diary: "diary", planner: "money", cash: "money", handover: "customers", admin: "admin", pricing: "cars" }[route] || "today";
  const tabs = [["today", "Today", I.today], ["diary", "Diary", I.viewing], ["cars", "Stock", I.cars], ["customers", "Customers", I.leads], ["money", "Accounts", I.money], ["marketing", "Marketing", I.handover], ["admin", "Admin", I.admin]];
  APP.dataset.route = route;
  APP.innerHTML = `
  <aside class="brand"><img src="icons/icon-192.png" alt="" width="36" height="36"><div><b>Motorwise</b><span>Desk</span></div></aside>
  <header class="top">
    ${view.back ? `<a class="back" href="${view.back}" aria-label="Back">${I.back}</a>` : ""}
    <h1>${esc(view.title)}</h1>
    ${S.mode === "github" ? `<span id="savestate" class="savestate ok" role="status">Saved</span>` : ""}
    <a class="who" href="#admin">${esc(S.user.name)}</a>
  </header>
  ${S.live ? "" : `<div class="sample">SAMPLE MODE: practice data on this phone only. Nothing is sent to customers.</div>`}
  <main>${view.html}</main>
  <nav class="tabs" aria-label="Main">${tabs.map(([k, l, ic]) => `<a href="#${k}" ${k === tab ? 'aria-current="page"' : ""} aria-label="${l}">${ic}<span class="l">${l}</span><span class="s">${{ customers: "People", money: "Money", marketing: "Posts" }[k] || l}</span></a>`).join("")}</nav>`;
  view.mount && view.mount(APP);
  paintSave();
  if (!view.keepScroll) window.scrollTo(0, 0);
}

/* ---------------- Sign in ---------------- */
async function renderLogin() {
  if (S.mode === "github") {
    APP.innerHTML = `<div class="login"><div class="card">
      <img src="icons/icon-192.png" alt="" width="64" height="64" style="border-radius:14px">
      <h1>Motorwise Desk</h1><p class="small" style="color:var(--mint)">Stock, sales and accounts for Motorwise Hereford.</p>
      <div class="panel">
        <button class="btn primary block" id="gh">Sign in with GitHub</button>
        <p class="muted">Use the same GitHub account as the website admin. A small window opens to confirm it's you.</p>
      </div></div></div>`;
    $("#gh").onclick = async () => { const b = $("#gh"); b.disabled = true; b.textContent = "Signing in…"; try { S.user = await S.store.signIn(); location.hash = "#today"; render(); } catch (err) { toast(err.message || "Sign-in failed", true); b.disabled = false; b.textContent = "Sign in with GitHub"; } };
    return;
  }
  if (S.live) {
    APP.innerHTML = `<div class="login"><form class="card" id="f">
      <img src="icons/icon-192.png" alt="" width="64" height="64" style="border-radius:14px">
      <h1>Motorwise Desk</h1><p class="small" style="color:var(--mint)">Sign in with your own email and password.</p>
      <div class="panel">
        <label class="f">Email<input class="i" name="email" type="email" autocomplete="username" required></label>
        <label class="f">Password<input class="i" name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn primary block">Sign in</button>
        <button type="button" class="btn block" id="forgot">Forgot password</button>
      </div></form></div>`;
    $("#f").onsubmit = async e => { e.preventDefault(); const d = formData(e.target); try { S.user = await S.store.signIn(d.email, d.password); location.hash = "#today"; render(); } catch (err) { toast(err.message || "Sign-in failed", true); } };
    $("#forgot").onclick = async () => { const email = $("#f").email.value; if (!email) return toast("Type your email first", true); try { await S.store.resetPassword(email); toast("Reset link sent if that email is on the team"); } catch (e) { toast(e.message, true); } };
    return;
  }
  await loadSettings();
  APP.innerHTML = `<div class="login"><div class="card">
    <img src="icons/icon-192.png" alt="" width="64" height="64" style="border-radius:14px">
    <h1>Motorwise Desk</h1>
    <div class="flag"><p>This copy is in <b>sample mode</b>: it runs on this phone with practice data so you can try everything. When Supabase is set up, each of you signs in with your own email and password.</p></div>
    <div class="panel"><h2>Continue as</h2>${S.team.map(t => `<button class="btn block" data-email="${esc(t.email)}" data-name="${esc(t.name)}">${esc(t.name)}</button>`).join("")}</div>
  </div></div>`;
  $$("[data-email]").forEach(b => b.onclick = async () => { S.user = await S.store.signIn(b.dataset.email); S.user.name = b.dataset.name; location.hash = "#today"; render(); });
}

/* ---------------- Today: the numbers, then what needs doing ---------------- */
const daysBetween = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 864e5));
async function today() {
  const [carsL, photos, hos, txs, custs, esL] = await Promise.all(["cars", "photos", "handovers", "transactions", "customers", "esign"].map(t => S.store.list(t)));
  const real = carsL.filter(c => !c.sample); const now = new Date(); const tdy = todayISO();
  const custName = id => custs.find(x => x.id === id)?.name || "";
  const items = [];
  for (const e of esL.filter(e => e.status === "pending")) items.push({ pri: Date.parse(e.expires_at) < Date.now() ? 1 : 2.6, href: `#handover/${e.handover_id}/preview`, t: `Waiting for ${esc(e.customer_name)} to sign`, s: `${esc(e.order_no)} · ${esc(e.reg)} · sent ${fmtDT(e.created_at)}`, tag: Date.parse(e.expires_at) < Date.now() ? ["failed", "Link expired"] : ["prepared", "To sign"] });
  for (const h of hos) {
    const c = carsL.find(x => x.id === h.car_id);
    if (h.status === "failed") items.push({ pri: 0.5, href: `#handover/${h.id}`, t: "Paperwork did not send", s: "Open to send again", tag: ["failed", "Failed"] });
    else if (h.status === "draft" && h.signatures?.customer?.method === "esign") items.push({ pri: 0.8, href: `#handover/${h.id}/preview`, t: `${esc(custName(h.customer_id) || "Customer")} has signed online`, s: `Issue and send the pack · ${esc(c ? c.reg : "")}`, tag: ["sent", "Signed"] });
    else if (h.status === "draft") items.push({ pri: 3, href: `#handover/${h.id}`, t: "Finish paperwork", s: esc(c ? `${carTitle(c)} ${c.reg}` : "Car not chosen yet") + (custName(h.customer_id) ? ` · ${esc(custName(h.customer_id))}` : ""), tag: ["prepared", "Draft"] });
    else if (h.status === "prepared") items.push({ pri: 2.5, href: `#handover/${h.id}`, t: "Pack ready, not sent", s: `${esc(custName(h.customer_id))} · ${esc(c?.reg || "")}`, tag: ["prepared", "Ready"] });
    if (h.delivery_date && h.delivery_date >= tdy && daysBetween(tdy, h.delivery_date) <= 7 && h.status !== "corrected") items.push({ pri: 1.8, href: `#handover/${h.id}`, t: `Delivery ${fmtDay(h.delivery_date)}`, s: `${esc(custName(h.customer_id))} · ${esc(c ? `${c.reg} ${carTitle(c)}` : "")}`, tag: ["reserved", "Delivery"] });
  }
  for (const c of real.filter(c => c.status === "preparing")) {
    const have = new Set(photos.filter(p => p.car_id === c.id).map(p => p.slot)); const missing = SLOTS.filter(s => s[0] !== "damage" && !have.has(s[0]));
    if (missing.length) items.push({ pri: 4, href: `#car/${c.id}`, t: `Photos needed: ${esc(c.reg)}`, s: missing.map(m => m[1]).join(", "), tag: ["preparing", "Photos"] });
  }
  for (const c of real.filter(c => c.status === "sold")) { const f = carFigures(c, txs, S.settings); if (f.owed > 0) items.push({ pri: 3.5, href: `#money-car/${c.id}`, t: `${money(f.owed)} not recorded as paid`, s: `${esc([c.stock_id, c.make, c.model].filter(Boolean).join(" "))} · sold ${fmtShort(c.sold_date)}${c.customer_id ? " · " + esc(custName(c.customer_id)) : ""}`, recv: { car: c.id, amt: f.owed } }); }
  for (const c of real.filter(c => c.sor && c.status === "sold")) { const ff = carFigures(c, txs, S.settings); if (ff.ownerOwed > 0) items.push({ pri: 2.2, href: `#car/${c.id}`, t: `Pay ${esc(c.sor_owner || "the owner")} ${money(ff.ownerOwed)}`, s: `Sale or return: ${esc(c.stock_id || c.reg)} has sold`, tag: ["failed", "Owed"] }); }
  for (const c of real.filter(c => c.sor && !OUT.includes(c.status) && c.sor_until && c.sor_until <= tdy)) items.push({ pri: 2.4, href: `#car/${c.id}`, t: `Sale or return agreement ended: ${esc(c.stock_id || c.reg)}`, s: `Agree a new date with ${esc(c.sor_owner || "the owner")} or return the car`, tag: ["prepared", "SOR"] });
  { const waiting = (await S.store.list("posts")).filter(p => p.status === "draft").length; if (waiting) items.push({ pri: 2.9, href: "#marketing", t: `${waiting} Facebook post${waiting === 1 ? "" : "s"} waiting for your OK`, s: "Read it, edit if you like, tap Approve", tag: ["prepared", "Marketing"] }); }
  for (const c of real.filter(c => !OUT.includes(c.status))) {
    if (!c.sor && !txs.some(t => t.car_id === c.id && t.type === "purchase")) items.push({ pri: 3.8, href: `#car/${c.id}`, t: `Add what you paid: ${esc(c.stock_id || c.reg)}`, s: esc(carTitle(c)), tag: ["preparing", "Accounts"] });
    if (S.mode === "github" && c.published && c.web_dirty) items.push({ pri: 2.8, href: `#car/${c.id}`, t: `Website listing out of date: ${esc(c.stock_id || c.reg)}`, s: "Open it and tap Update website listing", tag: ["prepared", "Website"] });
    if (S.mode === "github" && !c.published && c.status === "available") items.push({ pri: 2.9, href: `#car/${c.id}`, t: `Not on the website yet: ${esc(c.stock_id || c.reg)}`, s: "Open it and tap Publish to website", tag: ["new", "Website"] });
  }
  { const ps = pricingSettings(S.settings);
    for (const c of real.filter(c => !OUT.includes(c.status))) {
      const { pr, ld } = pricingFor(c, txs);
      if (ld.due && !(ps.auto && c.auto_price !== false)) items.push({ pri: 2.7, href: `#car/${c.id}`, t: `Price drop due: ${esc(c.stock_id || c.reg)} to ${money(ld.due.price)}`, s: `On sale ${ld.onSale} days · ${esc(carTitle(c))}`, tag: ["failed", "Price"] });
      else if (ld.tradeOut && c.status === "available") items.push({ pri: 3.2, href: `#car/${c.id}`, t: `On sale ${ld.onSale} days: ${esc(c.stock_id || c.reg)}`, s: `${money(pr.cost)} tied up. Trade it out or send it to auction?`, tag: ["failed", "Aged"] });
      { const m = motState(c, S.settings); if (m.needs) items.push({ pri: m.key === "expired" ? 1.9 : 3.1, href: `#car/${c.id}/details`, t: `${m.key === "expired" ? "MOT expired" : "Fresh MOT needed"}: ${esc(c.stock_id || c.reg)}`, s: `${esc(m.label)}${c.mot_expiry ? ` · ${fmtDate(c.mot_expiry)}` : ""} · book it before it sells`, tag: [m.key === "expired" ? "failed" : "new", "MOT"] }); }
      if (c.recall === "Yes" && !c.recall_fixed) items.push({ pri: 2.0, href: `#car/${c.id}/details`, t: `Safety recall outstanding: ${esc(c.stock_id || c.reg)}`, s: "Get it fixed at a franchised dealer (free) before selling", tag: ["failed", "Recall"] });
      if (!c.asking_price) items.push({ pri: 3.6, href: `#car/${c.id}`, t: `Set a price: ${esc(c.stock_id || c.reg)}`, s: `Recommended ${money(pr.rec)}${pr.basis === "cost" ? " (from cost, no market check yet)" : ""}`, tag: ["new", "Price"] });
      else if (!pr.market && c.status !== "sold") items.push({ pri: 4.2, href: `#car/${c.id}`, t: `Check the market: ${esc(c.stock_id || c.reg)}`, s: "Add 3 or more similar cars to price it properly", tag: ["new", "Price"] });
    } }
  items.sort((a, b) => a.pri - b.pri);
  // the numbers
  const mk = tdy.slice(0, 7), lastMk = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString().slice(0, 7);
  const stock = real.filter(c => !OUT.includes(c.status));
  const figs = new Map(real.map(c => [c.id, carFigures(c, txs, S.settings)]));
  const sold = real.filter(c => c.status === "sold");
  const inMonth = m => sold.filter(c => (c.sold_date || "").startsWith(m));
  const tot = (list, f) => list.reduce((t, c) => t + (f(c) || 0), 0);
  const soldM = inMonth(mk), soldL = inMonth(lastMk);
  const revM = tot(soldM, c => figs.get(c.id).salePrice + (Number(c.delivery_fee) || 0)), profM = tot(soldM, c => figs.get(c.id).profit), profL = tot(soldL, c => figs.get(c.id).profit);
  const stockVal = tot(stock, c => Number(c.asking_price)), tied = tot(stock, c => figs.get(c.id).cashTied);
  const ages = stock.map(c => daysBetween(c.purchase_date || c.created_at || tdy, tdy));
  const avgAge = ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : 0;
  const recentSold = sold.filter(c => c.sold_date && daysBetween(c.sold_date, tdy) <= 180 && (c.purchase_date || c.created_at));
  const avgSell = recentSold.length ? Math.round(recentSold.reduce((t, c) => t + daysBetween(c.purchase_date || c.created_at, c.sold_date), 0) / recentSold.length) : null;
  const owed = tot(sold, c => figs.get(c.id).owed);
  const deposits = tot(real.filter(c => c.status === "reserved"), c => figs.get(c.id).received);
  const toSign = esL.filter(e => e.status === "pending").length;
  const kpi = (href, k, v, sub) => `<a class="kpi" href="${href}"><span class="k">${k}</span><span class="v">${v}</span><span class="muted">${sub}</span></a>`;
  const delta = profL ? `${profM >= profL ? "+" : "−"}${money(Math.abs(profM - profL))} vs last month` : "this month";
  const recent = [...sold].sort((a, b) => (b.sold_date || "").localeCompare(a.sold_date || "")).slice(0, 6);
  const oldest = [...stock].sort((a, b) => (a.purchase_date || a.created_at || "").localeCompare(b.purchase_date || b.created_at || "")).slice(0, 6);
  const docState = c => { if (c.sold_to_trade) return `<span class="tag sample-t">Trade sale</span>`; const h = hos.filter(x => x.car_id === c.id && x.status !== "corrected").pop(); const e = esL.find(x => x.car_id === c.id && x.status === "pending"); return e ? `<span class="tag prepared">To sign</span>` : h ? `<span class="tag ${h.status === "sent" ? "sent" : "prepared"}">${{ sent: "Sent", prepared: "Ready", draft: "Draft", failed: "Failed" }[h.status] || h.status}</span>` : `<span class="muted">None</span>`; };
  const hello = now.getHours() < 12 ? "Morning" : now.getHours() < 18 ? "Afternoon" : "Evening";
  return {
    title: "Today",
    html: `
    <div class="row between"><h2>${hello}, ${esc(S.user.name)}</h2><span class="muted">${fmtDay(nowIso())}</span></div>
    <div class="kpis">
      ${kpi("#money", "Profit this month", money(profM), `${soldM.length} sold · ${delta}`)}
      ${kpi("#cars", "In stock", stock.length, `${money(stockVal)} at asking`)}
      ${kpi("#money", "Owed to you", money(owed), owed ? "still to collect" : "all paid")}
      ${kpi("#customers", "Waiting to sign", toSign, toSign === 1 ? "document pack" : "document packs")}
    </div>
    <nav class="quick two" aria-label="Quick actions">
      <a href="#car-new">${I.addcar}Add car</a>
      <a href="#handover/new">${I.handover}Start a sale</a>
    </nav>
    <div class="cols"><div class="col">
    ${await (async () => { const its = (await diaryItems()).filter(it => it.day >= tdy && it.day <= new Date(Date.now() + 2 * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10) && it.type !== "mot" && !it.done); return `<section class="panel"><div class="row between"><h2>Coming up</h2><a class="small" href="#diary">Diary</a></div>${its.length ? its.slice(0, 6).map(it => `<a class="ditem" href="${it.href || "#diary"}"><i style="background:${EV[it.type]?.[1]}"></i><span class="tm">${it.day === tdy ? "Today" : fmtDay(it.day + "T12:00").split(" ")[0]} ${esc(it.time || "")}</span><span class="grow"><b>${esc(it.title)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span></a>`).join("") : `<p class="muted">Nothing in the next 3 days. <a href="#diary">Add something</a></p>`}</section>`; })()}
    </div><div class="col">
    <section class="panel tight" aria-label="Needs doing">
      <div style="padding:14px 16px 6px"><h2>Needs doing <span class="muted">${items.length || ""}</span></h2></div>
      <div class="list">${items.length ? items.map(i => `<a href="${i.href}"><div class="grow"><div class="t">${i.t}</div><div class="s">${i.s}</div></div>${i.recv ? `<button class="btn sm primary" data-recv="${i.recv.car}" data-amt="${i.recv.amt}">Record payment</button>` : i.tag ? `<span class="tag ${i.tag[0]}">${i.tag[1]}</span>` : ""}<span class="chev">›</span></a>`).join("") : `<div class="empty">Nothing due.</div>`}</div>
    </section>
    </div></div>`,
    mount() { $$("[data-recv]").forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); txSheet({ car_id: b.dataset.recv, type: "balance", amount: Number(b.dataset.amt), date: todayISO() }); }); },
  };
}
const fmtShort = d => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";

/* ---------------- Customers: one list, their cars and their documents ---------------- */
async function custData() {
  const [custs, hos, carsL, esL, issues, txs] = await Promise.all(["customers", "handovers", "cars", "esign", "issues", "transactions"].map(t => S.store.list(t)));
  return { custs, hos, carsL, esL, issues, txs };
}
function docStatus(cid, d) {
  const e = d.esL.filter(x => x.customer_id === cid && x.status === "pending")[0]; if (e) return ["prepared", "Awaiting signature"];
  const h = d.hos.filter(x => x.customer_id === cid && x.status !== "corrected").sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))[0];
  if (!h) return null;
  if (h.status === "sent") return ["sent", "Docs sent"]; if (h.status === "prepared") return ["prepared", "Docs ready"]; if (h.status === "failed") return ["failed", "Send failed"];
  return h.signatures?.customer ? ["sent", "Signed, not issued"] : ["new", "Paperwork started"];
}
async function customers() {
  const d = await custData();
  const rows = d.custs.map(c => { const cars = d.carsL.filter(x => x.customer_id === c.id || d.hos.some(h => h.customer_id === c.id && h.car_id === x.id)); const owed = cars.reduce((t, x) => t + (x.status === "sold" && x.customer_id === c.id ? carFigures(x, d.txs, S.settings).owed : 0), 0); const last = d.hos.filter(h => h.customer_id === c.id).map(h => h.updated_at || h.created_at || "").sort().pop() || c.created_at || ""; return { c, cars, owed, last, st: docStatus(c.id, d) }; }).sort((a, b) => b.last.localeCompare(a.last));
  const awaiting = rows.filter(r => r.st && r.st[1] === "Awaiting signature").length, owedT = rows.reduce((t, r) => t + r.owed, 0);
  return {
    title: "Customers",
    html: `
    <a class="btn block" href="#documents">Signed documents archive</a><div class="kpis"><div class="kpi"><span class="k">Customers</span><span class="v">${rows.length}</span><span class="muted">on record</span></div><div class="kpi"><span class="k">Awaiting signature</span><span class="v">${awaiting}</span><span class="muted">packs out</span></div><div class="kpi"><span class="k">Balances due</span><span class="v">${money(owedT)}</span><span class="muted">from customers</span></div><a class="kpi" href="#handover/new"><span class="k">New sale</span><span class="v">+</span><span class="muted">start paperwork</span></a></div>
    <section class="panel tight"><div class="row between" style="padding:12px 16px"><input class="i" id="cq" type="search" placeholder="Search name, phone, reg or postcode" style="max-width:420px"><a class="btn primary" href="#customer/new">Add customer</a></div>
    ${rows.length ? `<table class="t ct"><thead><tr><th>Name</th><th>Phone</th><th>Car</th><th>Documents</th><th class="r">Balance</th></tr></thead><tbody>${rows.map(r => `<tr data-q="${esc([r.c.name, r.c.phone, r.c.email, r.c.postcode, ...r.cars.map(x => x.reg)].join(" ").toLowerCase())}" onclick="location.hash='#customer/${r.c.id}'"><td><a href="#customer/${r.c.id}"><b>${esc(r.c.name || "No name")}</b></a><div class="muted">${esc(r.c.postcode || "")}</div></td><td>${esc(r.c.phone || "")}</td><td>${r.cars.map(x => `<span class="plate sm">${esc(x.reg)}</span>`).join(" ")}</td><td>${r.st ? `<span class="tag ${r.st[0]}">${r.st[1]}</span>` : `<span class="muted">None</span>`}</td><td class="r num">${r.owed ? money(r.owed) : "–"}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No customers yet. They're added when you start a sale, or tap Add customer.</div>`}
    </section>`,
    mount() { const q = $("#cq"); if (q) q.oninput = () => { const v = q.value.trim().toLowerCase(); $$("tr[data-q]").forEach(tr => tr.hidden = v && !tr.dataset.q.includes(v)); }; },
  };
}
/* ---------------- Postcode → address finder for customer details (used on every form with address + postcode) ---------------- */
function postcodeFinder(form) {
  const pcI = form.querySelector('[name="postcode"]'), adI = form.querySelector('[name="address"]');
  if (!pcI || !adI || pcI.dataset.finder) return; pcI.dataset.finder = 1;
  const pcL = pcI.closest("label"), adL = adI.closest("label");
  const box = document.createElement("div"); box.className = "pcfind";
  box.innerHTML = `<div class="row" style="gap:8px;align-items:flex-end"></div><div class="pcres"></div>`;
  const row = box.firstChild; adL.before(box);
  pcL.style.flex = "1"; row.append(pcL);
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn"; btn.textContent = "Find address"; btn.style.marginBottom = "12px"; row.append(btn);
  const res = box.querySelector(".pcres");
  const go = async () => {
    const v = pcI.value.trim(); if (!v) { pcI.focus(); return; }
    btn.disabled = true; btn.textContent = "Finding…"; res.innerHTML = "";
    try {
      const d = await S.store.invoke("address-lookup", { postcode: v });
      if (d.error) throw new Error(d.error);
      pcI.value = d.postcode;
      if (d.addresses?.length) {
        res.innerHTML = `<label class="f">Pick the address<select class="i"><option value="">${d.addresses.length} addresses at ${esc(d.postcode)}</option>${d.addresses.map((a, i) => `<option value="${i}">${esc(a.join(", "))}</option>`).join("")}</select></label>`;
        res.querySelector("select").onchange = e => { const a = d.addresses[e.target.value]; if (a) { adI.value = a.join("\n"); res.innerHTML = ""; toast("Address filled in"); } };
      } else {
        const tail = [d.town, d.county].filter(Boolean);
        if (!adI.value.trim() && tail.length) adI.value = "\n" + tail.join("\n");
        res.innerHTML = `<p class="muted small" style="margin:0 0 10px">${esc(d.postcode)} is a real postcode${d.town ? ` in ${esc(d.town)}` : ""}. Type the house number and street on the first line.${d.full ? "" : " (Full address lists need a lookup key in Netlify.)"}</p>`;
        adI.focus(); adI.setSelectionRange(0, 0);
      }
    } catch (e) { res.innerHTML = `<p class="small" style="margin:0 0 10px;color:#B3261E">${esc(e.message || "Couldn't look that up")}</p>`; }
    btn.disabled = false; btn.textContent = "Find address";
  };
  btn.onclick = go;
  pcI.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
}

async function customerPage(id) {
  if (id === "new") return {
    title: "Add customer", back: "#customers",
    html: `<form class="panel" id="f"><label class="f">Full name<input class="i" name="name" required></label><div class="btns"><label class="f">Phone<input class="i" name="phone" type="tel"></label><label class="f">Email<input class="i" name="email" type="email"></label></div><label class="f">Address<textarea class="i" name="address" style="min-height:72px"></textarea></label><label class="f">Postcode<input class="i" name="postcode" autocapitalize="characters"></label><button class="btn primary block">Save customer</button></form>`,
    mount() { postcodeFinder($("#f")); $("#f").onsubmit = async e => { e.preventDefault(); const dd = formData(e.target); dd.postcode = (dd.postcode || "").toUpperCase(); const c = await S.store.insert("customers", { ...dd, added_by: S.user.email }); location.hash = `#customer/${c.id}`; }; },
  };
  const d = await custData(); const c = d.custs.find(x => x.id === id);
  if (!c) return { title: "Not found", back: "#customers", html: `<div class="empty">Customer not found.</div>` };
  const hos = d.hos.filter(h => h.customer_id === id).sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  const tel = (c.phone || "").replace(/\s/g, "");
  const block = h => {
    const car = d.carsL.find(x => x.id === h.car_id); const iss = d.issues.filter(i => i.handover_id === h.id).sort((a, b) => (b.issued_at || "").localeCompare(a.issued_at || ""));
    const e = d.esL.filter(x => x.handover_id === h.id && x.status !== "cancelled").sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))[0];
    const f = car && car.status === "sold" ? carFigures(car, d.txs, S.settings) : null;
    const st = { draft: "Paperwork in progress", prepared: "Pack ready, not sent", sent: "Pack sent", failed: "Sending failed", corrected: "Corrected (credit note)" }[h.status] || h.status;
    return `<section class="panel"><div class="row between"><h2>${car ? `<span class="plate">${esc(car.reg)}</span> ${esc(carTitle(car))}` : "Car not chosen"}</h2><span class="tag ${h.status === "draft" ? "prepared" : h.status}">${esc(st)}</span></div>
      <table class="t"><tbody>
        <tr><td>Price</td><td class="r num">${money2(h.price)}${Number(h.delivery_fee) ? ` + ${money2(h.delivery_fee)} delivery` : ""}</td></tr>
        ${f ? `<tr><td>Balance due</td><td class="r num">${f.owed ? `<b>${money2(f.owed)}</b>` : "Paid in full"}</td></tr>` : ""}
        ${h.delivery_date ? `<tr><td>Delivery</td><td class="r">${fmtDay(h.delivery_date)}</td></tr>` : ""}
        <tr><td>Customer signature</td><td class="r">${h.signatures?.customer ? `Signed ${fmtDT(h.signatures.customer.at)}${h.signatures.customer.method === "esign" ? " online" : " in person"}` : e?.status === "pending" ? `Link sent ${fmtDT(e.created_at)}, not signed yet` : "Not signed"}</td></tr>
      </tbody></table>
      ${iss.length ? `<div class="list" style="margin:8px -16px 0">${iss[0].files.map((fl, k) => `<button data-file="${iss[0].id}:${k}"><div class="grow"><div class="t">${esc(fl.kind === "combined" ? "Full pack (PDF)" : (DOCS.find(x => x.key === fl.kind)?.name || fl.kind))}</div><div class="s">${esc(iss[0].number)} · issued ${fmtDT(iss[0].issued_at)}</div></div><span class="chev">›</span></button>`).join("")}</div>` : ""}
      <div class="btns" style="margin-top:12px"><a class="btn ${h.status === "draft" ? "primary" : ""}" href="#handover/${h.id}${h.status === "draft" ? "/preview" : ""}">${h.status === "draft" ? "Continue paperwork" : "Open documents"}</a>${e?.status === "pending" && c.email ? `<button class="btn primary" data-esmail="${e.id}">Email signing link from enquiries@</button>` : ""}${e?.status === "pending" ? `<button class="btn" data-copy="${e.id}">Copy signing link</button>` : ""}${h.signed_pack ? `<button class="btn" data-signed="${h.id}">Open signed copy</button>${c.email ? `<button class="btn primary" data-signedmail="${h.id}">Email signed copy from enquiries@</button>` : ""}` : ""}${tel && e?.status === "pending" ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${waNumber(c.phone)}?text=${encodeURIComponent(esignMsg(e, c))}">Resend on WhatsApp</a>` : ""}</div>
    </section>`;
  };
  return {
    title: c.name || "Customer", back: "#customers",
    html: `<div class="cols"><div class="col">
      <section class="panel"><h2>${esc(c.name)}</h2><p class="small">${esc((c.address || "").replace(/\n/g, ", "))}${c.postcode ? `, ${esc(c.postcode)}` : ""}</p>
        <div class="btns">${tel ? `<a class="btn" href="tel:${esc(tel)}">Call</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${waNumber(c.phone)}">WhatsApp</a>` : ""}${c.email ? `<a class="btn" href="mailto:${esc(c.email)}">Email</a>` : ""}</div>
        <button class="btn primary block" id="startsale" style="margin-top:10px">Start new paperwork</button></section>
      ${hos.map(block).join("") || `<div class="empty">No paperwork yet.</div>`}
    </div><div class="col">
      <form class="panel" id="f"><h2>Details</h2>
        <label class="f">Full name<input class="i" name="name" value="${esc(c.name)}" required></label>
        <div class="btns"><label class="f">Phone<input class="i" name="phone" type="tel" value="${esc(c.phone)}"></label><label class="f">Email<input class="i" name="email" type="email" value="${esc(c.email)}"></label></div>
        <label class="f">Address<textarea class="i" name="address" style="min-height:72px">${esc(c.address)}</textarea></label>
        <label class="f">Postcode<input class="i" name="postcode" value="${esc(c.postcode)}" autocapitalize="characters"></label>
        <label class="f">Notes<textarea class="i" name="notes" style="min-height:72px">${esc(c.notes)}</textarea></label>
        <button class="btn block">Save changes</button></form>
    </div></div>`,
    mount() {
      postcodeFinder($("#f"));
      $("#f").onsubmit = async ev => { ev.preventDefault(); const dd = formData(ev.target); dd.postcode = (dd.postcode || "").toUpperCase(); await S.store.update("customers", id, dd); toast("Saved"); render(); };
      $("#startsale").onclick = () => { S.nextCustomer = id; location.hash = "#handover/new"; };
      $$("[data-copy]").forEach(b => b.onclick = async () => { const e = d.esL.find(x => x.id === b.dataset.copy); try { await navigator.clipboard.writeText(esignLink(e)); toast("Link copied"); } catch { prompt("Copy this link", esignLink(e)); } });
      $$("[data-esmail]").forEach(b => b.onclick = async () => { const e = d.esL.find(x => x.id === b.dataset.esmail); b.disabled = true; b.textContent = "Sending…";
        try { const r = await S.store.invoke("email", { kind: "esign", to: c.email, name: c.name, link: esignLink(e), order_no: e.order_no, car: e.car_title, reg: e.reg, balance: e.balance }); await S.store.update("esign", e.id, { emailed_at: nowIso(), emailed_to: r.to }); await audit("esign_emailed", { esign_id: e.id, to: r.to }); toast(`Signing link emailed to ${r.to}`); render(); }
        catch (err) { toast(err.message, true); b.disabled = false; b.textContent = "Email signing link from enquiries@"; } });
      $$("[data-signed]").forEach(b => b.onclick = async () => { const h = d.hos.find(x => x.id === b.dataset.signed); const blob = await S.store.fileBlob(h.signed_pack.path); if (!blob) return toast("File not found", true); await saveOrShare(new File([blob], h.signed_pack.name, { type: "application/pdf" }), h.signed_pack.name); });
      $$("[data-signedmail]").forEach(b => b.onclick = async () => { const h = d.hos.find(x => x.id === b.dataset.signedmail); const car = d.carsL.find(x => x.id === h.car_id); b.disabled = true; b.textContent = "Sending…";
        try { const blob = await S.store.fileBlob(h.signed_pack.path); const r = await S.store.invoke("email", { kind: "pack", signed: true, to: c.email, name: c.name, order_no: h.invoice_number || "", car: carTitle(car), reg: car.reg, attachments: [{ filename: h.signed_pack.name, content: await b64(blob) }] }); await audit("pack_delivery", { handover_id: h.id, via: "email", status: "sent", detail: `signed copy to ${r.to}` }); toast(`Signed copy emailed to ${r.to}`); }
        catch (err) { toast(err.message, true); } b.disabled = false; b.textContent = "Email signed copy from enquiries@"; });
      $$("[data-file]").forEach(b => b.onclick = async () => { const [iid, k] = b.dataset.file.split(":"); const fl = d.issues.find(i => i.id === iid).files[k]; const blob = await S.store.fileBlob(fl.path); if (!blob) return toast("File not found", true); await saveOrShare(new File([blob], fl.name, { type: "application/pdf" }), fl.name); });
    },
  };
}

/* ---------------- Cars ---------------- */
// Adds damage notes to a car's known-faults list without repeating ones already there.
function mergeFaults(existing, extra) {
  const have = String(existing || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  for (const n of extra.map(x => String(x || "").trim()).filter(Boolean)) if (!have.some(h => h.toLowerCase() === n.toLowerCase())) have.push(n);
  return have.join("\n");
}
// Orders a car's photos by what they show (exterior, interior, dash, boot, damage, other), keeping the order
// within each kind, and makes the first exterior shot the cover unless one was chosen.
async function arrangePhotos(carId) {
  const rank = k => { const i = SLOTS.findIndex(s => s[0] === k); return i < 0 ? SLOTS.length : i; };
  const ps = (await S.store.list("photos")).filter(p => p.car_id === carId).sort((a, b) => rank(a.slot) - rank(b.slot) || a.order - b.order);
  for (const [i, p] of ps.entries()) if (p.order !== i) await S.store.update("photos", p.id, { order: i });
  const c = await S.store.get("cars", carId);
  if (ps.length && (!c.cover_photo || !ps.some(p => p.id === c.cover_photo))) await S.store.update("cars", carId, { cover_photo: ps[0].id });
}
async function photoUrl(p, size = "thumb") { if (!p) return ""; if (S.mode === "github" && p.web_path && !S.store.fileCache.has(p.listing_path)) return size === "thumb" ? `/.netlify/images?url=${encodeURIComponent("/" + p.web_path)}&w=480&q=70` : "/" + p.web_path; return S.store.fileUrl(size === "thumb" ? p.thumb_path : size === "listing" ? p.listing_path : p.original_path); }

async function carNew() {
  return {
    title: "Add car", back: "#cars",
    html: `
    <form class="panel" id="f">
      <label class="f">Registration<input class="i plate-in" name="reg" autocomplete="off" autocapitalize="characters" required placeholder="AB12 CDE"></label>
      <button type="button" class="btn" id="lookup">Look up details</button>
      <p class="muted" id="lkmsg">Lookup is optional. You can always type the details yourself.</p>
      <div class="btns"><label class="f">Make<input class="i" name="make" required></label><label class="f">Model<input class="i" name="model" required></label></div>
      <label class="f">Version <span class="hint">e.g. 2.0 TDI SE</span><input class="i" name="variant"></label>
      <div class="btns"><label class="f">Year<input class="i" name="year" type="number" inputmode="numeric" min="1980" max="2030"></label><label class="f">Colour<input class="i" name="colour"></label></div>
      <div class="btns"><label class="f">Fuel<select class="i" name="fuel"><option></option><option>Petrol</option><option>Diesel</option><option>Hybrid</option><option>Electric</option></select></label><label class="f">Gearbox<select class="i" name="gearbox"><option></option><option>Manual</option><option>Automatic</option></select></label></div>
      <div class="btns"><label class="f">Mileage<input class="i" name="mileage" type="number" inputmode="numeric"></label><label class="f">MOT expiry<input class="i" name="mot_expiry" type="date"></label></div>
      <div class="btns"><label class="f">Keys<select class="i" name="keys"><option value="2">2 keys</option><option value="1" selected>1 key</option><option value="3">3 keys</option></select></label><label class="f">Service history<select class="i" name="service_history"><option value="">Not known</option><option>Full</option><option>Partial</option><option>None</option></select></label></div>
      <label class="f">Known faults or damage <span class="hint">one per line, e.g. Scuff on rear bumper</span><textarea class="i" name="known_faults"></textarea></label>
      <label class="row"><input type="checkbox" name="sor" id="sorchk"> Sale or return (selling it for someone else)</label>
      <div id="sorf" hidden style="gap:12px"><div class="btns"><label class="f">Owner's name<input class="i" name="sor_owner"></label><label class="f">Owner's phone<input class="i" name="sor_phone" type="tel"></label></div>
      <div class="btns"><label class="f">Owner gets (£) <span class="hint">when it sells</span><input class="i" name="sor_payout" type="number" inputmode="decimal" step="0.01"></label><label class="f">Agreement ends<input class="i" name="sor_until" type="date"></label></div></div>
      <div class="btns" id="boughtrow"><label class="f">Bought for (£)<input class="i" name="purchase" type="number" inputmode="decimal" step="0.01"></label><label class="f">Asking price (£)<input class="i" name="asking_price" type="number" inputmode="decimal"></label></div>
      <label class="f">Bought on<input class="i" name="purchase_date" type="date" value="${todayISO()}"></label>
      <button class="btn primary block">Save and add photos</button>
    </form>`,
    mount() {
      const f = $("#f");
      f.reg.addEventListener("input", () => { const p = f.reg.selectionStart; f.reg.value = f.reg.value.toUpperCase(); f.reg.setSelectionRange(p, p); });
      $("#sorchk").onchange = e => { $("#sorf").hidden = !e.target.checked; $("#sorf").style.display = e.target.checked ? "grid" : ""; const p = $('[name=purchase]'); if (p) { p.closest("label").hidden = e.target.checked; if (e.target.checked) p.value = ""; } };
      $("#lookup").onclick = async () => {
        const reg = plateFmt(f.reg.value).replace(/ /g, ""); if (!reg) return toast("Type the registration first", true);
        if (S.mode !== "github") { $("#lkmsg").textContent = "Lookup works when you're signed in to the Desk. Type the details below."; return; }
        const btn = $("#lookup"); btn.disabled = true; btn.textContent = "Looking up…";
        try {
          const d = await S.store.invoke("vehicle-lookup", { reg });
          const set = (k, v) => { if (v != null && v !== "" && f[k]) f[k].value = v; };
          set("make", d.make && cap(d.make)); set("model", d.model && cap(d.model)); set("colour", d.colour && cap(d.colour)); set("year", d.year);
          set("fuel", d.fuel && cap(d.fuel)); set("mot_expiry", d.motExpiry); if (d.lastMileage) set("mileage", d.lastMileage);
          f.dataset.lookup = JSON.stringify(d);
          $("#lkmsg").innerHTML = `Found: <b>${esc([d.year, cap(d.make || ""), cap(d.model || "")].filter(Boolean).join(" "))}</b>${d.engineCc ? `, ${d.engineCc}cc` : ""}${d.motTests ? `, ${d.motTests.length} MOT tests on record` : ""}. Check the details below.${d.warnings && d.warnings.length ? `<br><span class="muted">${esc(d.warnings.join(" "))}</span>` : ""}`;
        } catch (e) { $("#lkmsg").textContent = `${e.message}. Type the details below.`; }
        btn.disabled = false; btn.textContent = "Look up details";
      };
      f.onsubmit = async e => {
        e.preventDefault(); const d = formData(f);
        const lk = f.dataset.lookup ? JSON.parse(f.dataset.lookup) : {};
        const stock_id = nextStockId([], await S.store.list("cars"));
        const c = await S.store.insert("cars", { stock_id, engine_cc: lk.engineCc || null, mot_history: lk.motTests || null, mot_notes: lk.motSummary || "", first_registered: lk.firstRegistered || null, reg: plateFmt(d.reg), make: d.make, model: d.model, variant: d.variant, year: d.year, colour: d.colour, fuel: d.fuel, gearbox: d.gearbox, mileage: d.mileage, mot_expiry: d.mot_expiry, asking_price: d.asking_price, purchase_date: d.purchase_date, sor: !!d.sor, sor_owner: d.sor_owner || "", sor_phone: d.sor_phone || "", sor_payout: d.sor_payout || null, sor_until: d.sor_until || null, status: "preparing", keys: Number(d.keys) || 1, known_faults: d.known_faults || "", condition: "", service_history: d.service_history || "", mileage_checked: lk.motTests && lk.motTests.length > 1 ? lk.motTests.filter(t => t.mileage).map(t => t.mileage).reverse().every((m, i, a) => !i || m >= a[i - 1]) : null, added_by: S.user.email });
        if (d.purchase && !d.sor) await S.store.insert("transactions", { car_id: c.id, type: "purchase", amount: d.purchase, date: d.purchase_date || todayISO(), method: "bank", note: "Purchase", by: S.user.email });
        await audit("car_added", { car_id: c.id, stock_id });
        toast(`Car added as stock number ${stock_id}`); location.hash = `#car/${c.id}`;
      };
    },
  };
}
const cap = s => String(s).toLowerCase().replace(/\b\w/g, m => m.toUpperCase());

async function car(id, tab) {
  const c = await S.store.get("cars", id); if (!c) return { title: "Not found", back: "#cars", html: `<div class="empty">This car has been removed.</div>` };
  const [photosAll, txs, leadsAll, viewingsAll] = await Promise.all([S.store.list("photos"), S.store.list("transactions"), S.store.list("leads"), S.store.list("viewings")]);
  const photos = photosAll.filter(p => p.car_id === id).sort((a, b) => a.order - b.order);
  const urls = {}; await Promise.all(photos.map(async p => { urls[p.id] = await photoUrl(p); }));
  const have = new Set(photos.map(p => p.slot));
  const f = carFigures(c, txs, S.settings);
  const { pr, ld } = pricingFor(c, txs);
  const ctx = txs.filter(t => t.car_id === id).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const txLabel = { purchase: "Purchase", expense: "Cost", deposit: "Deposit in", part_payment: "Part-payment in", balance: "Balance in", refund: "Refund out", sor_payout: "Paid to owner (SOR)" };
  return {
    title: c.reg, back: "#cars", keepScroll: (() => { const k = car.lastId === id; car.lastId = id; return k; })(),
    html: `
    <section class="panel carhead">
      <div class="row between"><div class="grow"><h1>${esc(carTitle(c))}</h1><p class="muted">${c.stock_id ? `<b>Stock no. ${esc(c.stock_id)}</b>` : `<button class="btn" id="giveid" style="min-height:36px">Give it a stock number</button>`}${c.variant ? " · " + esc(c.variant) : ""}</p></div><span class="plate">${esc(c.reg)}</span></div>
      ${c.sample ? `<p><span class="tag sample-t">Sample record</span></p>` : ""}
      <div class="facts">
        <div><span class="k">Asking price</span><span class="v">${c.asking_price ? money(c.asking_price) : "Not set"}</span></div>
        <div><span class="k">${f.sold ? "Profit" : "Cost so far"}</span><span class="v ${f.sold && f.profit < 0 ? "neg" : ""}">${money(f.sold ? f.profit : f.cashTied)}</span></div>
        <div><span class="k">${f.sold ? "Sold" : "In stock"}</span><span class="v">${f.sold ? fmtDate(c.sold_date) : ageTag(ageDays(c))}</span></div>
        <div><span class="k">MOT until</span><span class="v ${c.mot_expiry && c.mot_expiry < todayISO() ? "neg" : ""}">${c.mot_expiry ? fmtDate(c.mot_expiry) : "Not set"}</span></div>
        <div><span class="k">Mileage · keys</span><span class="v">${c.mileage ? Number(c.mileage).toLocaleString("en-GB") : "Not set"} · ${c.keys ? `${c.keys} key${c.keys == 1 ? "" : "s"}` : "keys?"}</span></div>
        <div><span class="k">Website</span><span class="v">${c.published ? (c.status === "sold" ? "Shown as SOLD" : c.web_dirty ? "Needs update" : "Live") : "Not listed"}</span></div>
      </div>
      <div class="btns" style="align-items:end"><label class="f" style="flex:1">Stage<select class="i" id="stage">${CAR_STAGES.filter(([k]) => k !== "returned" || c.sor || c.status === "returned").map(([k, l]) => `<option value="${k}" ${c.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${c.status !== "sold" ? `<a class="btn navy" href="#handover/new/${c.id}">Start sale paperwork</a><button class="btn" id="tradesold" type="button">Sold to trade</button>` : c.sold_to_trade ? `<button class="btn" id="tradeinv" type="button">Trade invoice (PDF)</button>` : ""}</div>
      ${c.sold_to_trade ? `<p class="muted" style="margin:0">Sold to the trade${c.trade_buyer ? `: <b>${esc(c.trade_buyer)}</b>` : ""}. No customer paperwork needed.</p>` : ""}
    </section>
    <nav class="ctabs" role="tablist" aria-label="Car sections">${CAR_TABS.map(([k, l]) => `<button role="tab" data-tab-btn="${k}" aria-selected="${k === (CAR_TABS.some(t => t[0] === tab) ? tab : "overview")}">${l}${k === "price" && ld.due ? ' <i class="dotr"></i>' : ""}</button>`).join("")}</nav>
    <div data-tab="overview" class="tabpane">
      ${verdictCard(c, pr, ld)}
      ${!OUT.includes(c.status) ? (() => { const rd = readiness(c, photosAll, txs); return `<section class="panel"><div class="row between"><h2>${c.status === "preparing" ? "Getting it on sale" : "Listing checklist"}</h2><span class="muted">${rd.done}/${rd.total} done${c.status === "preparing" ? ` · ${ageDays(c)} days so far` : ""}</span></div>
        <div class="steps">${rd.items.map(i => `<i class="${i[1] ? "on" : ""}"></i>`).join("")}</div>
        <div class="todo">${rd.items.map(([l, ok, t]) => ok ? `<div class="ok">✓ ${esc(l)}</div>` : `<a href="#car/${c.id}/${t}">○ ${esc(l)} <span>›</span></a>`).join("")}</div></section>`; })() : ""}
      ${buyersPanel(c, leadsAll, viewingsAll)}
    </div>
    <div data-tab="price" class="tabpane">${pricingPanel(c, pr, ld) || `<section class="panel"><p class="muted">This car is ${esc(stageLabel(CAR_STAGES, c.status).toLowerCase())}. Pricing is for cars in stock.</p></section>`}</div>
    ${c.sor ? `<details class="panel acc" data-tab="overview" id="cs-sor" open><summary><h2>Sale or return</h2><span class="muted">${esc(c.sor_owner || "Owner")} gets ${money(c.sor_payout || 0)}${f.ownerOwed ? ` · <b class="neg">you owe ${money(f.ownerOwed)}</b>` : ""}</span></summary>
      <div class="calc">
        <div class="l"><span>Owner</span><span>${esc(c.sor_owner || "Not entered")}${c.sor_phone ? ` · <a href="tel:${esc(c.sor_phone)}">${esc(c.sor_phone)}</a>` : ""}</span></div>
        <div class="l"><span>Owner gets when it sells</span><span class="num">${money2(f.payout)}</span></div>
        ${c.sor_until ? `<div class="l"><span>Agreement ends</span><span>${fmtDate(c.sor_until)}</span></div>` : ""}
        ${f.sold ? `<div class="l"><span>Sold for</span><span class="num">${money2(f.salePrice + f.delivery)}</span></div><div class="l"><span>Your commission</span><span class="num">${money2(f.salePrice + f.delivery - f.payout)}</span></div><div class="l"><span>− Your costs</span><span class="num">${money2(f.expenses)}</span></div><div class="l tot"><span>Your profit</span><span class="num">${money2(f.profit)}</span></div><div class="l"><span>Paid to owner so far</span><span class="num">${money2(f.ownerPaid)}</span></div>` : `<div class="l"><span>Your costs so far</span><span class="num">${money2(f.expenses)}</span></div><div class="l tot"><span>Your commission at asking price</span><span class="num">${c.asking_price ? money2(Number(c.asking_price) - f.payout) : "–"}</span></div>`}
      </div>
      ${f.ownerOwed ? `<button class="btn primary block" id="payowner">Record ${money(f.ownerOwed)} paid to ${esc(c.sor_owner || "the owner")}</button>` : ""}
      <p class="muted">The owner's share is their money, not part of your profit. Change the owner, share or end date under Vehicle details.</p></details>` : ""}
    <details class="panel acc" data-tab="photos" id="cs-photos" ${secOpen("cs-photos") || (!photos.length) ? "open" : ""}><summary><h2>Photos</h2><span class="muted">${photos.length} photo${photos.length === 1 ? "" : "s"} · ${SLOTS.filter(([k]) => k !== "damage" && have.has(k)).length}/4 checklist</span></summary>
      <div class="check" aria-label="Photo checklist">${SLOTS.map(([k, l]) => `<div class="${have.has(k) ? "ok" : ""}">${have.has(k) ? "✓ " : ""}${l}</div>`).join("")}</div>
      <label class="f">Next photo is of<select class="i" id="slot">${SLOTS.map(([k, l]) => `<option value="${k}" ${!have.has(k) && SLOTS.find(s => !have.has(s[0]))?.[0] === k ? "selected" : ""}>${l}</option>`).join("")}<option value="other">Other</option></select></label>
      <div class="btns">
        <label class="btn primary">Take photo<input type="file" accept="image/*" capture="environment" id="cam" hidden></label>
        <label class="btn">Upload<input type="file" accept="image/*" multiple id="up" hidden></label>
        ${photos.length > 1 ? `<button class="btn" id="arrange">Auto-arrange</button>` : ""}
      </div>
      ${photos.length ? `<div class="photos">${photos.map((p, i) => `<div class="ph" style="background-image:url('${urls[p.id]}')">${c.cover_photo === p.id || (!c.cover_photo && i === 0) ? '<span class="cover">Cover</span>' : ""}<span class="cap"><span>${esc(stageLabel([...SLOTS, ["other", "Other"]], p.slot))}</span><span>${i + 1}</span></span><button data-ph="${p.id}" aria-label="Photo options"><span>⋯</span></button></div>`).join("")}</div>
      <button class="btn block" id="sharelist">Share listing photos</button>` : `<p class="muted">Take the checklist photos first. Each is saved at listing size for the website.</p>`}
    </details>
    <details class="panel acc" data-tab="advert" id="cs-web" ${secOpen("cs-web") ? "open" : ""}><summary><h2>Website listing</h2><span class="muted">${c.published ? (c.status === "sold" ? "shown as SOLD" : c.web_dirty ? "changed since publishing" : "live") : "not listed"}</span></summary>
      ${websitePanel(c, photos)}
    </details>
    <details class="panel acc" data-tab="money" id="cs-money" ${secOpen("cs-money") || (!f.purchase && !c.sor) ? "open" : ""}><summary><h2>Money</h2><span class="muted">${f.sold ? `profit ${money(f.profit)}` : `${money(f.cashTied)} tied up`}${f.owed ? ` · ${money(f.owed)} owed` : ""}</span></summary>
      ${!f.purchase && !c.sor ? `<form class="flag" id="paid" style="display:grid;gap:8px"><b>What did you pay for this car?</b><div class="btns"><label class="f">Amount (£)<input class="i" name="amount" type="number" inputmode="decimal" step="0.01" required></label><label class="f">Date<input class="i" name="date" type="date" value="${esc(c.purchase_date || todayISO())}"></label></div><button class="btn primary">Save purchase price</button></form>` : ""}
      <div class="calc">${f.sold ? `<div class="l"><span>Sold for</span><span class="num">${money2(f.salePrice)}</span></div>${f.delivery ? `<div class="l"><span>+ Delivery charge</span><span class="num">${money2(f.delivery)}</span></div>` : ""}` : ""}${f.lines.map(([k, v]) => `<div class="l"><span>${f.sold ? "− " : ""}${k}</span><span class="num">${money2(v)}</span></div>`).join("")}<div class="l tot"><span>${f.sold ? "Profit" : "Cash tied up"}</span><span class="num">${money2(f.sold ? f.profit : f.cashTied)}</span></div><div class="muted">${esc(f.working)}</div></div>
      <div class="list" style="margin:0 -16px">${ctx.map(t => `<button data-tx="${t.id}"><div class="grow"><div class="t">${esc(txLabel[t.type] || t.type)}${t.category ? `: ${esc(t.category)}` : ""}</div><div class="s">${fmtDate(t.date)} · ${esc(t.note || "")}${t.receipt_path ? " · receipt" : ""}</div></div><span class="num">${money2(t.amount)}</span></button>`).join("")}</div>
      <div class="btns"><button class="btn" id="addexp">Add cost</button><button class="btn" id="adddep">${f.sold ? "Record payment" : "Take deposit"}</button><a class="btn" href="#money-car/${c.id}">Full breakdown</a></div>
    </details>
    <details class="panel acc" data-tab="details" id="detbox" ${!c.make || !c.model || secOpen("detbox") ? "open" : ""}><summary><h2>Vehicle details</h2><span class="muted">${[c.fuel, c.gearbox, c.colour].filter(Boolean).join(" · ") || "make, mileage, MOT, faults"}</span></summary>
      <div class="btns"><button class="btn" id="relook" type="button">Fill from DVLA and MOT records</button></div><p class="muted" id="rlmsg" style="margin-top:0">Fills MOT expiry, MOT history, colour, fuel and engine size. Only empty boxes are filled, and MOT details are always refreshed.</p>
      <form id="det" style="display:grid;gap:12px">
        <div class="btns"><label class="f">Make<input class="i" name="make" value="${esc(c.make)}"></label><label class="f">Model<input class="i" name="model" value="${esc(c.model)}"></label></div>
        <label class="f">Version<input class="i" name="variant" value="${esc(c.variant)}"></label>
        <div class="btns"><label class="f">Year<input class="i" name="year" type="number" value="${esc(c.year)}"></label><label class="f">Colour<input class="i" name="colour" value="${esc(c.colour)}"></label></div>
        <div class="btns"><label class="f">Fuel<input class="i" name="fuel" value="${esc(c.fuel)}"></label><label class="f">Gearbox<input class="i" name="gearbox" value="${esc(c.gearbox)}"></label></div>
        <div class="btns"><label class="f">Mileage<input class="i" name="mileage" type="number" value="${esc(c.mileage)}"></label><label class="f">MOT expiry<input class="i" name="mot_expiry" type="date" value="${esc(c.mot_expiry)}"></label></div>
        <div class="btns"><label class="f">Asking price (£)<input class="i" name="asking_price" type="number" value="${esc(c.asking_price)}"></label><label class="f">Keys<input class="i" name="keys" type="number" value="${esc(c.keys)}"></label></div>
        <div class="btns"><label class="f">Body<select class="i" name="body"><option></option>${["Hatchback", "Estate", "Saloon", "SUV", "MPV", "Coupe", "Convertible", "Van"].map(x => `<option ${c.body === x ? "selected" : ""}>${x}</option>`).join("")}</select></label><label class="f">Doors<input class="i" name="doors" type="number" value="${esc(c.doors)}"></label></div>
        <div class="btns"><label class="f">Engine <span class="hint">e.g. 1.6 petrol</span><input class="i" name="engine" value="${esc(c.engine)}"></label><label class="f">Engine size (cc)<input class="i" name="engine_cc" type="number" value="${esc(c.engine_cc)}"></label></div>
        <label class="row"><input type="checkbox" name="mileage_approx" ${c.mileage_approx ? "checked" : ""}> Mileage is approximate</label>
        ${c.recall === "Yes" ? `<label class="row"><input type="checkbox" name="recall_fixed" ${c.recall_fixed ? "checked" : ""}> The outstanding safety recall has been fixed</label>` : ""}
        <label class="f">VIN <span class="hint">(optional, shown on the order form)</span><input class="i" name="vin" value="${esc(c.vin)}"></label>
        <label class="row"><input type="checkbox" name="sor" ${c.sor ? "checked" : ""}> Sale or return (selling it for someone else)</label>
        <div class="btns"><label class="f">Owner's name<input class="i" name="sor_owner" value="${esc(c.sor_owner)}"></label><label class="f">Owner's phone<input class="i" name="sor_phone" type="tel" value="${esc(c.sor_phone)}"></label></div>
        <div class="btns"><label class="f">Owner gets (£) <span class="hint">when it sells</span><input class="i" name="sor_payout" type="number" step="0.01" value="${esc(c.sor_payout)}"></label><label class="f">Agreement ends<input class="i" name="sor_until" type="date" value="${esc(c.sor_until)}"></label></div>
        <label class="f">Equipment <span class="hint">One per line, e.g. Air conditioning</span><textarea class="i" name="equipment">${esc(c.equipment)}</textarea></label>
        <label class="f">MOT notes <span class="hint">Last test result and any advisories</span><textarea class="i" name="mot_notes">${esc(c.mot_notes)}</textarea></label>
        <label class="f">Service history<input class="i" name="service_history" value="${esc(c.service_history)}"></label>
        <label class="f">Known faults <span class="hint">One per line. Shown on the website and on the order form the buyer signs</span><textarea class="i" name="known_faults">${esc(c.known_faults)}</textarea></label>
        <label class="f">Condition notes<textarea class="i" name="condition">${esc(c.condition)}</textarea></label>
        <button class="btn primary block">Save details</button>
      </form>
    </details>
    <button class="btn danger block" data-tab="details" id="del">Delete car</button>`,
    mount() {
      mountCarTabs(c, tab);
      mountVerdict(c, pr, ld);
      $("#stage").onchange = async e => {
        const to = e.target.value;
        if (to === "sold" && c.status !== "sold") { e.target.value = c.status; return soldSheet(c); }
        await S.store.update("cars", id, { status: to, ...(to === "available" && !c.price_launch_at && c.asking_price ? { price_launch_at: todayISO(), price_launch: c.price_launch || Number(c.asking_price), price_step: -1 } : {}) }); await audit("car_stage", { car_id: id, to }); toast(`Marked ${stageLabel(CAR_STAGES, to)}`);
        if (S.mode === "github" && c.published) { const off = ["preparing", "returned"].includes(to); try { await syncWebsite(id, { remove: off }); toast(off ? "Taken off the website" : "Website updated"); } catch (err) { toast("Website not updated: " + err.message, true); } render(); }
      };
      mountWebsite(c, photos);
      mountPricing(c, pr, ld);
      $$("details.acc").forEach(d => d.ontoggle = () => secSave(d.id, d.open));
      const ts = $("#tradesold"); if (ts) ts.onclick = () => soldSheet(c, { trade: true });
      const ti = $("#tradeinv"); if (ti) ti.onclick = async () => { const ctx = { biz: S.settings, car: c, buyer: { name: c.trade_buyer, contact: c.trade_contact }, figures: f, invoiceNo: `${c.stock_id || c.reg}-T`, issuedAt: c.sold_date }; const blob = await buildPdf(ctx, ["trade"]); const n = `Trade-invoice-${(c.reg || "").replace(/ /g, "")}.pdf`; await saveOrShare(new File([blob], n, { type: "application/pdf" }), n); };
      const ar = $("#arrange"); if (ar) ar.onclick = async () => { await arrangePhotos(id); toast("Photos arranged: exterior first, then interior, dash, boot and damage"); render(); };
      $("#relook").onclick = async () => {
        const b = $("#relook"); b.disabled = true; b.textContent = "Looking up…";
        try {
          const d = await S.store.invoke("vehicle-lookup", { reg: c.reg.replace(/ /g, "") }); const cur = await S.store.get("cars", id); const patch = {};
          const fillIf = (k, v) => { if (v != null && v !== "" && (cur[k] == null || cur[k] === "")) patch[k] = v; };
          fillIf("make", d.make && cap(d.make)); fillIf("model", d.model && cap(d.model)); fillIf("colour", d.colour && cap(d.colour)); fillIf("year", d.year); fillIf("fuel", d.fuel && cap(d.fuel)); fillIf("engine_cc", d.engineCc); fillIf("first_registered", d.firstRegistered);
          if (d.motExpiry) patch.mot_expiry = d.motExpiry; if (d.motSummary) patch.mot_notes = d.motSummary; patch.recall = d.recall || null; patch.mot_checked_at = todayISO(); if (d.motTests && d.motTests.length) patch.mot_history = d.motTests;
          if (!cur.mileage && d.lastMileage) patch.mileage = d.lastMileage;
          if (cur.published) patch.web_dirty = true;
          if (d.motTests && d.motTests.length) { const ms = d.motTests.filter(t => t.mileage).sort((a, b) => a.date.localeCompare(b.date)).map(t => t.mileage); patch.mileage_checked = ms.length > 1 && ms.every((m, i) => !i || m >= ms[i - 1]); }
          await S.store.update("cars", id, patch);
          toast(d.motExpiry ? `MOT until ${fmtDate(d.motExpiry)}${d.warnings?.length ? ". " + d.warnings.join(" ") : ""}` : "Details filled"); render();
        } catch (e) { $("#rlmsg").textContent = e.message; b.disabled = false; b.textContent = "Fill from DVLA and MOT records"; }
      };
      const po = $("#payowner"); if (po) po.onclick = () => txSheet({ car_id: id, type: "sor_payout", amount: f.ownerOwed, note: `Sale or return payout to ${c.sor_owner || "owner"}` });
      const gi = $("#giveid"); if (gi) gi.onclick = async () => { const sid = nextStockId([], await S.store.list("cars")); await S.store.update("cars", id, { stock_id: sid }); toast(`Stock number ${sid} given`); render(); };
      $("#det").onsubmit = async e => { e.preventDefault(); await S.store.update("cars", id, { ...formData(e.target), ...(c.published ? { web_dirty: true } : {}) }); toast(c.published ? "Saved. Tap Update website listing to put it live." : "Saved"); render(); };
      const addPhotos = async files => {
        const slot = $("#slot").value; let order = photos.length; toast(`Saving ${files.length} photo${files.length > 1 ? "s" : ""}…`);
        for (const file of files) {
          const pid = uid(); const base = `cars/${id}/${pid}`;
          const listing = await resizeImage(file, 2560, 0.9), thumb = await resizeImage(file, 640, 0.8);
          const origPath = S.mode === "github" ? `${base}/listing.jpg` : `${base}/original-${(file.name || "photo.jpg").replace(/[^\w.-]/g, "_")}`;
          if (S.mode !== "github") await S.store.putFile(origPath, file);
          await S.store.putFile(`${base}/listing.jpg`, listing); await S.store.putFile(`${base}/thumb.jpg`, thumb);
          await S.store.insert("photos", { id: pid, car_id: id, slot, order: order++, original_path: origPath, listing_path: `${base}/listing.jpg`, thumb_path: `${base}/thumb.jpg`, by: S.user.email });
        }
        await arrangePhotos(id); toast("Photos saved"); render();
      };
      $("#cam").onchange = e => e.target.files.length && addPhotos([...e.target.files]);
      $("#up").onchange = e => e.target.files.length && addPhotos([...e.target.files]);
      $$("[data-ph]").forEach(b => b.onclick = () => {
        const p = photos.find(x => x.id === b.dataset.ph); const i = photos.indexOf(p);
        sheet(`<h2>Photo ${i + 1}</h2><img src="${urls[p.id]}" alt="" style="width:100%;border-radius:8px">
          <label class="f">This photo shows<select class="i" id="ps">${[...SLOTS, ["other", "Other"]].map(([k, l]) => `<option value="${k}" ${p.slot === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          ${p.slot === "damage" ? `<label class="f">What's the damage? <span class="hint">e.g. Scuff on rear bumper. Added to the known faults on the website and the order form</span><input class="i" id="pnote" value="${esc(p.note)}"></label>` : ""}
          <button class="btn primary" data-a="cover">Use as cover photo</button>
          <div class="btns"><button class="btn" data-a="up" ${i === 0 ? "disabled" : ""}>Move earlier</button><button class="btn" data-a="down" ${i === photos.length - 1 ? "disabled" : ""}>Move later</button></div>
          <button class="btn" data-a="orig">Save original</button>
          <button class="btn danger" data-a="del">Delete photo</button><button class="btn" data-close>Close</button>`, (el, close) => {
          $("#ps", el).onchange = async ev => { await S.store.update("photos", p.id, { slot: ev.target.value }); close(); render(); };
          const pn = $("#pnote", el); if (pn) pn.onchange = async ev => { await S.store.update("photos", p.id, { note: ev.target.value.trim() }); await S.store.update("cars", id, { known_faults: mergeFaults((await S.store.get("cars", id)).known_faults, [ev.target.value]), ...(c.published ? { web_dirty: true } : {}) }); toast("Damage added to known faults"); };
          $$("[data-a]", el).forEach(x => x.onclick = async () => {
            const a = x.dataset.a;
            if (a === "cover") await S.store.update("cars", id, { cover_photo: p.id });
            if (a === "up" || a === "down") { const j = a === "up" ? i - 1 : i + 1; const q = photos[j]; await S.store.update("photos", p.id, { order: q.order }); await S.store.update("photos", q.id, { order: p.order }); }
            if (a === "orig") { const blob = await S.store.fileBlob(p.original_path); if (blob) await saveOrShare(blob, `${c.reg.replace(/ /g, "")}-${i + 1}.jpg`); return; }
            if (a === "del") { if (!confirm("Delete this photo?")) return; await S.store.remove("photos", p.id); if (c.cover_photo === p.id) await S.store.update("cars", id, { cover_photo: null }); }
            close(); render();
          });
        });
      });
      const sl = $("#sharelist"); if (sl) sl.onclick = async () => {
        const files = []; const ordered = c.cover_photo ? [photos.find(p => p.id === c.cover_photo), ...photos.filter(p => p.id !== c.cover_photo)] : photos;
        for (const [i, p] of ordered.entries()) { const b = await S.store.fileBlob(p.listing_path); if (b) files.push(new File([b], `${c.reg.replace(/ /g, "")}-${String(i + 1).padStart(2, "0")}.jpg`, { type: "image/jpeg" })); }
        if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files }); } catch { } } else for (const fl of files) await saveOrShare(fl, fl.name);
      };
      const pd = $("#paid"); if (pd) pd.onsubmit = async e => { e.preventDefault(); const d = formData(e.target); await S.store.insert("transactions", { car_id: id, type: "purchase", amount: d.amount, date: d.date, method: "bank", note: "Purchase", by: S.user.email }); await S.store.update("cars", id, { purchase_date: d.date }); toast("Purchase price saved"); render(); };
      $("#addexp").onclick = () => txSheet({ car_id: id, type: "expense" });
      $("#adddep").onclick = () => txSheet({ car_id: id, type: f.sold ? "balance" : "deposit" });
      $$("[data-tx]").forEach(b => b.onclick = () => txSheet(ctx.find(t => t.id === b.dataset.tx)));
      $("#del").onclick = async () => { if (txs.some(t => t.car_id === id && IN_TYPES.includes(t.type))) return toast("This car has payments recorded, so it can't be deleted. Mark it Sold or record a refund instead.", true); if (!confirm(`Delete ${c.reg} and its photos and costs?`)) return; for (const p of photos) await S.store.remove("photos", p.id); for (const t of ctx) await S.store.remove("transactions", t.id); await S.store.remove("cars", id); await audit("car_deleted", { reg: c.reg }); location.hash = "#cars"; };
    },
  };
}

// Quick "mark as sold" for sales done without the handover flow.
let RECV = {};
const recvd = id => RECV[id] || 0;
async function soldSheet(c, opts = {}) {
  const txs = await S.store.list("transactions"); RECV = {}; for (const t of txs) if (t.car_id && IN_TYPES.includes(t.type)) RECV[t.car_id] = (RECV[t.car_id] || 0) + Number(t.amount || 0); else if (t.car_id && t.type === "refund") RECV[t.car_id] = (RECV[t.car_id] || 0) - Number(t.amount || 0);
  sheet(`<h2>Mark ${esc(c.reg)} as sold</h2><p class="muted">For the full paperwork (order form, terms, signatures) use <b>Start handover</b> instead.</p>
    <form id="sf" style="display:grid;gap:12px">
      <label class="row" style="background:#F4F7F8;padding:10px;border-radius:8px"><input type="checkbox" name="trade" id="sftrade" ${opts.trade ? "checked" : ""}> <span><b>Sold to the trade</b> (another dealer or trader). No order form, terms or signatures needed.</span></label>
      <div class="btns" id="sftradebox" ${opts.trade ? "" : "hidden"}><label class="f">Trade buyer<input class="i" name="trade_buyer" placeholder="e.g. Smith Motors" ${opts.trade ? "required" : ""}></label><label class="f">Their phone or email <span class="hint">optional</span><input class="i" name="trade_contact"></label></div>
      <div class="btns"><label class="f">Sold for (£)<input class="i" name="sold_price" type="number" inputmode="decimal" step="0.01" value="${esc(c.asking_price || "")}" required></label><label class="f">Date sold<input class="i" name="sold_date" type="date" value="${todayISO()}" required></label></div>
      <div class="btns"><label class="f">Part exchange value (£) <span class="hint">blank if none</span><input class="i" name="px_value" type="number" inputmode="decimal"></label><label class="f">Delivery charge (£) <span class="hint">blank if none</span><input class="i" name="delivery_fee" type="number" inputmode="decimal"></label></div>
      ${(() => { const got = recvd(c.id); return got ? `<p class="muted" style="margin:0">Already received: ${money2(got)} (deposits). Only the rest is recorded as the balance.</p>` : ""; })()}
      <label class="row"><input type="checkbox" name="paid" checked> Customer has paid in full</label>
      ${c.sor ? `<label class="row"><input type="checkbox" name="payowner"> I've paid the owner their ${money(c.sor_payout || 0)} (sale or return)</label>` : ""}
      <label class="f">Paid by<select class="i" name="method"><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option></select></label>
      <button class="btn primary block">Mark sold</button><button type="button" class="btn block" data-close>Cancel</button></form>`, (el, close) => {
    $("#sftrade", el).onchange = ev => { $("#sftradebox", el).hidden = !ev.target.checked; $("[name=trade_buyer]", el).required = ev.target.checked; };
    $("#sf", el).onsubmit = async e => {
      e.preventDefault(); const d = formData(e.target);
      await S.store.update("cars", c.id, { status: "sold", sold_price: d.sold_price, sold_date: d.sold_date, px_value: d.px_value || 0, delivery_fee: Number(d.delivery_fee) || 0, sold_to_trade: !!d.trade, trade_buyer: d.trade ? d.trade_buyer || "" : "", trade_contact: d.trade ? d.trade_contact || "" : "" });
      if (d.paid) { const due = Math.round(((Number(d.sold_price) || 0) + (Number(d.delivery_fee) || 0) - (Number(d.px_value) || 0) - recvd(c.id)) * 100) / 100; if (due > 0) await S.store.insert("transactions", { car_id: c.id, type: "balance", amount: due, date: d.sold_date, method: d.method, note: "Paid in full", by: S.user.email }); }
      if (c.sor && d.payowner && Number(c.sor_payout)) await S.store.insert("transactions", { car_id: c.id, type: "sor_payout", amount: c.sor_payout, date: d.sold_date, method: "bank", note: `Sale or return payout to ${c.sor_owner || "owner"}`, by: S.user.email });
      await audit(d.trade ? "car_sold_trade" : "car_sold_quick", { car_id: c.id, price: d.sold_price, buyer: d.trade_buyer || "" }); close();
      toast(`Sold for ${money(d.sold_price)}`);
      if (S.mode === "github" && c.published) { try { await syncWebsite(c.id); toast("Marked sold on the website"); } catch (err) { toast("Website not updated: " + err.message, true); } }
      render();
    };
  });
}

/* ---------------- Interested buyers on a car ---------------- */
function buyersPanel(c, leadsAll, viewingsAll) {
  const ls = leadsAll.filter(l => l.car_id === c.id && l.stage !== "closed").sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  const soon = Date.now() - 3 * 3600e3;
  const vs = viewingsAll.filter(v => v.car_id === c.id && !v.outcome && v.at && new Date(v.at).getTime() > soon).sort((a, b) => a.at.localeCompare(b.at));
  const who = id => (leadsAll.find(l => l.id === id) || {}).name || "Customer";
  return `<section class="panel tight"><div style="padding:16px 16px 4px" class="row between"><h2>Interested buyers</h2><span class="muted">${ls.length} lead${ls.length === 1 ? "" : "s"}</span></div>
    ${vs.length ? `<div style="padding:0 16px"><p class="muted" style="margin:4px 0">Viewings booked</p></div><div class="list">${vs.map(v => `<a href="#viewing/${v.id}"><div class="grow"><div class="t">${fmtDT(v.at)}</div><div class="s">${esc(who(v.lead_id))}${v.assigned_to ? ` · with ${esc(nameOf(v.assigned_to))}` : ""}</div></div><span class="tag prepared">Viewing</span></a>`).join("")}</div>` : ""}
    <div class="list">${ls.length ? ls.map(l => `<a href="#lead/${l.id}"><div class="grow"><div class="t">${esc(l.name || "Unknown")}</div><div class="s">${esc(stageLabel(LEAD_STAGES, l.stage))}${l.phone ? ` · ${esc(l.phone)}` : ""}${l.assigned_to ? ` · ${esc(nameOf(l.assigned_to))}` : ""}</div></div>${I.chev || ""}</a>`).join("") : `<div class="muted" style="padding:12px 16px">Nobody linked to this car yet. When someone asks about it, add them here, or set "Interested in" on their lead.</div>`}</div>
    <div class="btns" style="padding:12px 16px 16px"><a class="btn" href="#lead-new/${c.id}">Add enquiry</a><a class="btn" href="#viewing-new//${c.id}">Book viewing</a></div>
  </section>`;
}

/* ---------------- Website listing ---------------- */
function websitePanel(c, photos) {
  if (S.mode !== "github") return `<p class="muted">Publishing to motorwisehereford.co.uk works when the Desk is opened from the website (motorwisehereford.co.uk/desk).</p>`;
  const live = c.published && c.status !== "sold";
  const url = `${CONFIG.GITHUB.siteUrl}/#car-${[c.make, c.model, c.variant].filter(Boolean).join(" ").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${(c.stock_id || "").toLowerCase()}`;
  return `<div id="web">
    <p class="webstate"><span class="dot ${live ? "on" : ""}"></span>${c.published ? (c.status === "sold" ? "On the website with a SOLD banner" : `Live${c.stock_id ? " · " + esc(c.stock_id) : ""}`) : "Not on the website"}</p>
    ${c.published_at ? `<p class="muted">Last published ${fmtDate(c.published_at)}${c.web_dirty ? " · <b>you've changed things since</b>" : ""}</p>` : ""}
    <label class="f">Description <span class="hint">What buyers read. Only write what you know is true.</span><textarea class="i" id="wdesc" style="min-height:140px">${esc(c.description || "")}</textarea></label>
    <button class="btn" id="wgen" type="button">Write it for me from the details</button>
    <label class="row"><input type="checkbox" id="wfeat" ${c.web_featured ? "checked" : ""}> Show first on the homepage</label>
    <label class="row"><input type="checkbox" id="wvalet" ${c.valet_preview ? "checked" : ""}> Photos include digital valet previews (adds a note under the gallery)</label>
    ${!photos.length ? `<div class="flag">Add at least one photo before publishing.</div>` : ""}
    ${!c.asking_price ? `<p class="muted">No asking price set, so the website will show "Call for price".</p>` : ""}
    <button class="btn primary block" id="wpub" ${photos.length ? "" : "disabled"}>${c.published ? "Update website listing" : "Publish to website"}</button>
    ${c.published ? `<div class="btns"><a class="btn" href="${url}" target="_blank" rel="noopener">View on website</a><button class="btn danger" id="wrem">Remove from website</button></div>` : ""}
    <p class="muted">Changes show on motorwisehereford.co.uk within about 5 minutes. Sold cars stay on the site with a SOLD banner.</p>
    ${c.status !== "sold" && photos.length ? `<button class="btn block" id="wmkt" type="button">Post on Facebook Marketplace</button>` : ""}
  </div>`;
}
function mountWebsite(c, photos) {
  if (S.mode !== "github") return;
  const save = async patch => { await S.store.update("cars", c.id, { ...patch, web_dirty: !!c.published }); };
  $("#wdesc").onchange = e => save({ description: e.target.value });
  const mk = $("#wmkt"); if (mk) mk.onclick = () => marketplaceSheet(c, photos);
  $("#wfeat").onchange = e => save({ web_featured: e.target.checked });
  $("#wvalet").onchange = e => save({ valet_preview: e.target.checked });
  $("#wgen").onclick = async () => { const cur = await S.store.get("cars", c.id); const t = writeUp(cur, { includes: pricingSettings(S.settings).price_includes }); if ($("#wdesc").value.trim() && !confirm("Replace the description with a new one written from the details?")) return; $("#wdesc").value = t; await save({ description: t }); toast("Description written. Check it and edit anything."); };
  $("#wpub").onclick = async () => {
    const b = $("#wpub"); b.disabled = true; b.textContent = "Publishing…";
    try {
      const cur = await S.store.get("cars", c.id);
      if (cur.status === "preparing") { await S.store.update("cars", c.id, { status: "available" }); }
      await syncWebsite(c.id);
      toast("Published. It'll show on the website within about 5 minutes."); render();
    } catch (e) { toast("Couldn't publish: " + e.message, true); b.disabled = false; b.textContent = c.published ? "Update website listing" : "Publish to website"; }
  };
  const rem = $("#wrem"); if (rem) rem.onclick = async () => { if (!confirm("Take this car off the website? Its listing and photos are removed from the site, but stay here in the Desk.")) return; try { await syncWebsite(c.id, { remove: true }); toast("Removed from the website"); render(); } catch (e) { toast(e.message, true); } };
}
async function syncWebsite(carId, opts = {}) {
  await S.store.flush();
  const [cur, allPhotos, allCars] = await Promise.all([S.store.get("cars", carId), S.store.list("photos"), S.store.list("cars")]);
  const ph = allPhotos.filter(p => p.car_id === carId).sort((a, b) => a.order - b.order);
  const ordered = cur.cover_photo ? [ph.find(p => p.id === cur.cover_photo), ...ph.filter(p => p.id !== cur.cover_photo)].filter(Boolean) : ph;
  const r = await publishCar(S.store, cur, ordered, allCars, opts);
  for (const [pid, path] of r.photoPatch) await S.store.update("photos", pid, { web_path: path });
  await S.store.update("cars", carId, opts.remove ? { published: false, web_paths: [], web_dirty: false } : { stock_id: r.stockId, published: true, web_paths: r.paths, published_at: new Date().toISOString(), web_dirty: false, ...(!cur.price_launch_at && cur.asking_price ? { price_launch_at: todayISO(), price_launch: cur.price_launch || Number(cur.asking_price), price_step: -1 } : {}) });
  await audit(opts.remove ? "web_removed" : "web_published", { car_id: carId, stock_id: r.stockId });
  await S.store.flush();
}

// Add or edit a money record (cost, overhead, deposit, payment, refund) with an optional receipt photo.
function txSheet(t) {
  const isNew = !t.id; const type = t.type;
  const title = { expense: "Cost for this car", overhead: "Business overhead", deposit: "Deposit taken", part_payment: "Part-payment", balance: "Balance payment", refund: "Refund to customer", purchase: "Purchase price", sor_payout: "Payment to owner (sale or return)" }[type] || "Money";
  const cats = type === "expense" ? EXPENSE_CATS : type === "overhead" ? OVERHEAD_CATS : null;
  sheet(`<h2>${title}</h2><form id="tf" style="display:grid;gap:12px">
    <label class="f">Amount (£)<input class="i" name="amount" type="number" inputmode="decimal" step="0.01" required value="${esc(t.amount ?? "")}"></label>
    ${cats ? `<label class="f">Type<select class="i" name="category">${cats.map(x => `<option ${t.category === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>` : ""}
    <div class="btns"><label class="f">Date<input class="i" name="date" type="date" value="${esc(t.date || todayISO())}"></label>
    <label class="f">${["expense", "overhead", "purchase", "refund", "sor_payout"].includes(type) ? "Paid by" : "Paid by customer"}<select class="i" name="method">${[["bank", "Bank transfer"], ["cash", "Cash"], ["card", "Card"], ["other", "Other"]].map(([k, l]) => `<option value="${k}" ${t.method === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <label class="f">Note<input class="i" name="note" value="${esc(t.note || "")}"></label>
    ${["expense", "overhead", "purchase"].includes(type) ? `<label class="btn">${t.receipt_path ? "Replace receipt photo" : "Add receipt photo"}<input type="file" accept="image/*" name="receipt" hidden></label><p class="muted" id="rmsg">${t.receipt_path ? "Receipt saved." : ""}</p>` : ""}
    <button class="btn primary block">${isNew ? "Save" : "Save changes"}</button>
    ${!isNew ? `<div class="btns">${t.receipt_path ? `<button type="button" class="btn" id="vr">View receipt</button>` : "<span></span>"}<button type="button" class="btn danger" id="dt">Delete</button></div>` : ""}
    <button type="button" class="btn" data-close>Cancel</button></form>`, (el, close) => {
    let receipt = null; const rf = el.querySelector("[name=receipt]"); if (rf) rf.onchange = e => { receipt = e.target.files[0]; $("#rmsg", el).textContent = "Receipt photo ready to save."; };
    $("#tf", el).onsubmit = async e => {
      e.preventDefault(); const d = formData(e.target); delete d.receipt;
      const row = { ...t, ...d, by: t.by || S.user.email };
      if (receipt) { const small = await resizeImage(receipt, 2000, 0.85); row.receipt_path = `receipts/${uid()}.jpg`; await S.store.putFile(row.receipt_path, small); }
      if (isNew) await S.store.insert("transactions", row); else await S.store.update("transactions", t.id, row);
      await audit(isNew ? "money_added" : "money_edited", { type, amount: d.amount, car_id: t.car_id || null });
      close(); toast("Saved"); render();
    };
    const vr = $("#vr", el); if (vr) vr.onclick = async () => { const b = await S.store.fileBlob(t.receipt_path); if (b) window.open(URL.createObjectURL(b)); };
    const dt = $("#dt", el); if (dt) dt.onclick = async () => { if (t.handover_id) return toast("This payment is on an issued handover pack. Record a refund instead.", true); if (!confirm("Delete this record?")) return; await S.store.remove("transactions", t.id); await audit("money_deleted", { type, amount: t.amount }); close(); render(); };
  });
}

/* ---------------- Leads and viewings ---------------- */
async function leads(seg = "leads", filter) {
  const [list, views, carsL] = await Promise.all([S.store.list("leads"), S.store.list("viewings"), S.store.list("cars")]);
  if (seg === "viewings") {
    const upcoming = views.filter(v => !v.outcome).sort((a, b) => (a.at || "").localeCompare(b.at || ""));
    const past = views.filter(v => v.outcome).sort((a, b) => (b.at || "").localeCompare(a.at || "")).slice(0, 20);
    const row = v => { const l = list.find(x => x.id === v.lead_id) || {}; const c = carsL.find(x => x.id === v.car_id); return `<a href="#viewing/${v.id}"><div class="grow"><div class="t">${fmtDT(v.at)}</div><div class="s">${esc(l.name || "")} · ${esc(c ? c.reg : "")} · ${esc(nameOf(v.assigned_to))}</div></div>${v.outcome ? `<span class="tag">${esc(v.outcome)}</span>` : ""}<span class="chev">›</span></a>`; };
    return { title: "Leads", html: segs("viewings") + `<a class="btn primary block" href="#viewing-new">Book viewing</a><div class="panel tight"><div style="padding:14px 16px 6px"><h2>Coming up</h2></div><div class="list">${upcoming.map(row).join("") || `<div class="empty">No viewings booked.</div>`}</div></div>${past.length ? `<div class="panel tight"><div style="padding:14px 16px 6px"><h2>Done</h2></div><div class="list">${past.map(row).join("")}</div></div>` : ""}` };
  }
  const f = filter || "open";
  const shown = list.filter(l => f === "open" ? !["sold", "closed"].includes(l.stage) : f === "mine" ? isMe(l.assigned_to) && !["sold", "closed"].includes(l.stage) : l.stage === f).sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  const chips = [["open", "Open"], ["mine", "Mine"], ...LEAD_STAGES];
  return {
    title: "Leads",
    html: segs("leads") + `<a class="btn primary block" href="#lead-new">Add lead</a>
    <div class="chips" role="group" aria-label="Filter">${chips.map(([k, l]) => `<button aria-pressed="${k === f}" data-f="${k}">${l}</button>`).join("")}</div>
    <div class="panel tight"><div class="list">${shown.map(l => { const c = carsL.find(x => x.id === l.car_id); return `<a href="#lead/${l.id}"><div class="grow"><div class="t">${esc(l.name || "Unknown")} ${l.sample ? '<span class="tag sample-t">Sample</span>' : ""}</div><div class="s">${esc(l.source || "")}${c ? ` · ${esc(c.reg)}` : ""} · ${esc(nameOf(l.assigned_to))}${l.follow_up ? ` · follow up ${fmtDT(l.follow_up)}` : ""}</div></div><span class="tag ${l.stage}">${stageLabel(LEAD_STAGES, l.stage)}</span></a>`; }).join("") || `<div class="empty">No leads here.</div>`}</div></div>`,
    mount() { $$("[data-f]").forEach(b => b.onclick = () => location.hash = `#leads/leads/${b.dataset.f}`); },
  };
}
const segs = (on) => `<div class="chips" role="tablist"><button aria-pressed="${on === "leads"}" onclick="location.hash='#leads/leads'">Leads</button><button aria-pressed="${on === "viewings"}" onclick="location.hash='#leads/viewings'">Viewings</button></div>`;
const teamOptions = (sel, allowNone = true) => `${allowNone ? `<option value="">Unassigned</option>` : ""}${S.team.map(t => `<option value="${esc(t.email)}" ${t.email === sel ? "selected" : ""}>${esc(t.name)}</option>`).join("")}`;
const carOptions = (carsL, sel, allowNone = true) => `${allowNone ? `<option value="">No particular car</option>` : ""}${carsL.filter(c => !OUT.includes(c.status) || c.id === sel).map(c => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${esc(c.reg)} · ${esc(carTitle(c))}</option>`).join("")}`;

async function leadNew(carId) {
  const carsL = await S.store.list("cars");
  return {
    title: "Add lead", back: "#leads",
    html: `<form class="panel" id="f">
      <label class="f">Name<input class="i" name="name" autocomplete="off" required></label>
      <div class="btns"><label class="f">Phone<input class="i" name="phone" type="tel" inputmode="tel"></label><label class="f">Came in by<select class="i" name="source">${SOURCES.map(s => `<option>${s}</option>`).join("")}</select></label></div>
      <label class="f">Email<input class="i" name="email" type="email"></label>
      <label class="f">Interested in<select class="i" name="car_id">${carOptions(carsL, carId || "")}</select></label>
      <label class="f">What did they say?<textarea class="i" name="notes" placeholder="Paste or type their message"></textarea></label>
      <div class="btns"><label class="f">Assign to<select class="i" name="assigned_to">${teamOptions("")}</select></label><label class="f">Follow up<input class="i" name="follow_up" type="datetime-local" value="${localDT(new Date(Date.now() + 3600e3))}"></label></div>
      <button class="btn primary block">Save lead</button></form>`,
    mount() {
      $("#f").onsubmit = async e => {
        e.preventDefault(); const d = formData(e.target);
        const l = await S.store.insert("leads", { ...d, follow_up: d.follow_up ? new Date(d.follow_up).toISOString() : null, stage: "new", messages: d.notes ? [{ at: nowIso(), by: S.user.email, dir: "in", text: d.notes }] : [], created_by: S.user.email });
        await audit("lead_added", { lead_id: l.id }); toast(d.assigned_to ? `Lead saved and assigned to ${nameOf(d.assigned_to)}` : "Lead saved. Both of you will be notified."); location.hash = `#lead/${l.id}`;
      };
    },
  };
}

async function lead(id) {
  const l = await S.store.get("leads", id); if (!l) return { title: "Not found", back: "#leads", html: `<div class="empty">Lead removed.</div>` };
  const [carsL, views] = await Promise.all([S.store.list("cars"), S.store.list("viewings")]);
  const c = carsL.find(x => x.id === l.car_id);
  const myViews = views.filter(v => v.lead_id === id).sort((a, b) => (b.at || "").localeCompare(a.at || ""));
  const first = (l.name || "").split(" ")[0];
  const waText = c ? `Hi ${first}, it's ${S.user.name} from ${S.settings.trading_name} about the ${carTitle(c)} (${c.reg}).` : `Hi ${first}, it's ${S.user.name} from ${S.settings.trading_name}.`;
  return {
    title: l.name || "Lead", back: "#leads",
    html: `
    <section class="panel">
      <div class="row between"><div><h1>${esc(l.name)}</h1><p class="muted">${esc(l.source || "")} · added ${fmtDate(l.created_at)}</p></div><span class="tag ${l.stage}">${stageLabel(LEAD_STAGES, l.stage)}</span></div>
      ${l.phone ? `<div class="btns"><a class="btn primary" href="${telHref(l.phone)}">Call</a><a class="btn primary" href="${waHref(l.phone, waText)}" target="_blank" rel="noopener">WhatsApp</a></div><p class="muted num">${esc(l.phone)}${l.email ? ` · ${esc(l.email)}` : ""}</p>` : `<p class="muted">No phone number saved.</p>`}
      ${c ? `<a class="row" href="#car/${c.id}" style="text-decoration:none;color:inherit"><span class="plate">${esc(c.reg)}</span><span class="grow">${esc(carTitle(c))}</span><span class="num">${c.asking_price ? money(c.asking_price) : ""}</span></a>` : ""}
    </section>
    <section class="panel">
      <div class="btns"><label class="f">Stage<select class="i" id="stage">${LEAD_STAGES.map(([k, v]) => `<option value="${k}" ${l.stage === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="f">Assigned to<select class="i" id="assign">${teamOptions(l.assigned_to)}</select></label></div>
      ${!l.assigned_to ? `<button class="btn" id="takeit">I'll take this one</button>` : ""}
      <label class="f">Follow up<input class="i" id="fu" type="datetime-local" value="${l.follow_up ? localDT(new Date(l.follow_up)) : ""}"></label>
      <div class="btns"><button class="btn" data-fu="2">In 2 hours</button><button class="btn" data-fu="tomorrow">Tomorrow 10:00</button></div>
    </section>
    <section class="panel">
      <h2>Messages and notes</h2>
      ${(l.messages || []).length ? `<div style="display:grid;gap:8px">${(l.messages || []).map(m => `<div class="calc" style="${m.dir === "out" ? "background:var(--mint-l)" : ""}"><div class="muted">${m.dir === "out" ? "Sent by " + esc(nameOf(m.by)) : m.dir === "in" ? "From customer" : "Note by " + esc(nameOf(m.by))} · ${fmtDT(m.at)}${m.channel ? " · " + esc(m.channel) : ""}</div><div>${esc(m.text).replace(/\n/g, "<br>")}</div></div>`).join("")}</div>` : `<p class="muted">Nothing logged yet.</p>`}
      <form id="msg" style="display:grid;gap:8px"><textarea class="i" name="text" placeholder="Paste a WhatsApp message or add a note" required></textarea>
      <div class="btns three"><button class="btn" name="dir" value="in">They said</button><button class="btn" name="dir" value="out">We said</button><button class="btn" name="dir" value="note">Note</button></div></form>
    </section>
    <section class="panel">
      <div class="row between"><h2>Viewings</h2><a class="btn" href="#viewing-new/${id}">Book viewing</a></div>
      ${myViews.map(v => `<a href="#viewing/${v.id}" class="row" style="text-decoration:none;color:inherit"><span class="grow">${fmtDT(v.at)} · ${esc(nameOf(v.assigned_to))}</span>${v.outcome ? `<span class="tag">${esc(v.outcome)}</span>` : `<span class="tag reserved">Booked</span>`}</a>`).join("") || `<p class="muted">None yet.</p>`}
    </section>
    <section class="panel"><h2>Details</h2><form id="det" style="display:grid;gap:12px">
      <label class="f">Name<input class="i" name="name" value="${esc(l.name)}"></label>
      <div class="btns"><label class="f">Phone<input class="i" name="phone" type="tel" value="${esc(l.phone)}"></label><label class="f">Email<input class="i" name="email" type="email" value="${esc(l.email)}"></label></div>
      <label class="f">Interested in<select class="i" name="car_id">${carOptions(carsL, l.car_id)}</select></label>
      <button class="btn block">Save details</button></form></section>
    <button class="btn danger block" id="del">Delete lead</button>`,
    mount() {
      const up = async (patch, msg) => { await S.store.update("leads", id, patch); msg && toast(msg); render(); };
      $("#stage").onchange = e => { audit("lead_stage", { lead_id: id, to: e.target.value }); up({ stage: e.target.value }, "Stage updated"); };
      $("#assign").onchange = e => up({ assigned_to: e.target.value || null }, e.target.value ? `Assigned to ${nameOf(e.target.value)}` : "Unassigned");
      const ti = $("#takeit"); if (ti) ti.onclick = () => up({ assigned_to: S.user.email }, "It's yours");
      $("#fu").onchange = e => up({ follow_up: e.target.value ? new Date(e.target.value).toISOString() : null, follow_up_notified: false }, "Follow-up set");
      $$("[data-fu]").forEach(b => b.onclick = () => { const d = new Date(); if (b.dataset.fu === "2") d.setHours(d.getHours() + 2); else { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); } up({ follow_up: d.toISOString(), follow_up_notified: false, assigned_to: l.assigned_to || S.user.email }, `Follow up ${fmtDT(d.toISOString())}`); });
      let dir = "note"; $$("#msg button").forEach(b => b.onclick = () => dir = b.value);
      $("#msg").onsubmit = e => { e.preventDefault(); const text = e.target.text.value.trim(); if (!text) return; const stage = dir === "out" && l.stage === "new" ? "replied" : l.stage; up({ messages: [...(l.messages || []), { at: nowIso(), by: S.user.email, dir, text, channel: l.source === "WhatsApp" ? "WhatsApp" : "" }], stage }, "Logged"); };
      $("#det").onsubmit = e => { e.preventDefault(); up(formData(e.target), "Saved"); };
      $("#del").onclick = async () => { if (!confirm("Delete this lead and its notes?")) return; await S.store.remove("leads", id); location.hash = "#leads"; };
    },
  };
}

async function viewingNew(leadId, carId) {
  const [leadsL, carsL] = await Promise.all([S.store.list("leads"), S.store.list("cars")]);
  const l = leadsL.find(x => x.id === leadId);
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(11, 0, 0, 0);
  return {
    title: "Book viewing", back: leadId ? `#lead/${leadId}` : "#leads/viewings",
    html: `<form class="panel" id="f">
      <label class="f">Customer<select class="i" name="lead_id"><option value="">New customer…</option>${leadsL.filter(x => !["sold", "closed"].includes(x.stage) || x.id === leadId).map(x => `<option value="${x.id}" ${x.id === leadId ? "selected" : ""}>${esc(x.name)}${x.phone ? " · " + esc(x.phone) : ""}</option>`).join("")}</select></label>
      <div id="newc" class="btns" ${leadId ? "hidden" : ""}><label class="f">Name<input class="i" name="name"></label><label class="f">Phone<input class="i" name="phone" type="tel"></label></div>
      <label class="f">Car<select class="i" name="car_id" required>${carOptions(carsL, carId || (l ? l.car_id : ""), false)}</select></label>
      <label class="f">When<input class="i" name="at" type="datetime-local" value="${localDT(d)}" required></label>
      <label class="f">Who's meeting them<select class="i" name="assigned_to">${teamOptions(S.user.email, false)}</select></label>
      <label class="f">Notes<input class="i" name="notes"></label>
      <button class="btn primary block">Book viewing</button></form>`,
    mount() {
      const f = $("#f"); f.lead_id.onchange = () => $("#newc").hidden = !!f.lead_id.value;
      f.onsubmit = async e => {
        e.preventDefault(); const d = formData(f); let lid = d.lead_id;
        if (!lid) { if (!d.name) return toast("Add the customer's name", true); const nl = await S.store.insert("leads", { name: d.name, phone: d.phone, source: "Phone", car_id: d.car_id, stage: "viewing_booked", assigned_to: d.assigned_to, messages: [], created_by: S.user.email }); lid = nl.id; }
        else await S.store.update("leads", lid, { stage: "viewing_booked", car_id: d.car_id, assigned_to: (leadsL.find(x => x.id === lid) || {}).assigned_to || d.assigned_to });
        const v = await S.store.insert("viewings", { lead_id: lid, car_id: d.car_id, at: new Date(d.at).toISOString(), assigned_to: d.assigned_to, notes: d.notes, by: S.user.email });
        await audit("viewing_booked", { viewing_id: v.id }); toast("Viewing booked"); location.hash = `#viewing/${v.id}`;
      };
    },
  };
}

async function viewing(id) {
  const v = await S.store.get("viewings", id); if (!v) return { title: "Not found", back: "#leads/viewings", html: "" };
  const [l, c] = await Promise.all([S.store.get("leads", v.lead_id), S.store.get("cars", v.car_id)]);
  const loc = S.settings.viewing_location || "";
  const confirmText = `Hi ${(l?.name || "").split(" ")[0]}, your viewing of the ${carTitle(c)} (${c?.reg}) is booked for ${fmtDT(v.at)} at ${loc}. Any problems, message this number. ${S.user.name}, ${S.settings.trading_name}`;
  return {
    title: "Viewing", back: "#leads/viewings",
    html: `<section class="panel">
      <h1>${fmtDT(v.at)}</h1>
      <p><a href="#lead/${l?.id}">${esc(l?.name || "")}</a> · ${esc(nameOf(v.assigned_to))} meeting them</p>
      ${c ? `<p class="row"><span class="plate">${esc(c.reg)}</span>${esc(carTitle(c))}</p>` : ""}
      ${v.notes ? `<p class="muted">${esc(v.notes)}</p>` : ""}
      ${l?.phone ? `<div class="btns"><a class="btn primary" href="${telHref(l.phone)}">Call</a><a class="btn primary" target="_blank" rel="noopener" href="${waHref(l.phone, confirmText)}">Send confirmation</a></div>` : ""}
      <button class="btn" id="ics">Add to my calendar</button>
    </section>
    <section class="panel"><h2>How did it go?</h2>
      <div class="btns"><button class="btn" data-o="Sold">Sold</button><button class="btn" data-o="Thinking">Thinking about it</button><button class="btn" data-o="No show">No show</button><button class="btn" data-o="Not for them">Not for them</button></div>
      ${v.outcome ? `<p>Outcome: <b>${esc(v.outcome)}</b></p>` : ""}
      <div class="btns"><label class="f">Move to<input class="i" id="at" type="datetime-local" value="${localDT(new Date(v.at))}"></label><label class="f">Who<select class="i" id="who">${teamOptions(v.assigned_to, false)}</select></label></div>
    </section>
    ${v.outcome === "Sold" && c && c.status !== "sold" ? `<a class="btn navy block" href="#handover/new/${c.id}/${l?.id || ""}">Start handover</a>` : ""}
    <button class="btn danger block" id="del">Cancel viewing</button>`,
    mount() {
      $$("[data-o]").forEach(b => b.onclick = async () => { await S.store.update("viewings", id, { outcome: b.dataset.o }); if (l) { if (b.dataset.o === "Not for them") await S.store.update("leads", l.id, { stage: "closed" }); if (b.dataset.o === "Thinking") await S.store.update("leads", l.id, { follow_up: new Date(Date.now() + 864e5).toISOString(), follow_up_notified: false }); } if (b.dataset.o === "Sold" && c && c.status === "available") await S.store.update("cars", c.id, { status: "reserved" }); toast("Saved"); render(); });
      $("#at").onchange = async e => { await S.store.update("viewings", id, { at: new Date(e.target.value).toISOString(), notified: false }); toast("Moved"); render(); };
      $("#who").onchange = async e => { await S.store.update("viewings", id, { assigned_to: e.target.value, notified: false }); toast(`${nameOf(e.target.value)} is meeting them`); render(); };
      $("#ics").onclick = () => { const s = new Date(v.at), e = new Date(s.getTime() + 30 * 60000); const f = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, ""); downloadText(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Motorwise Desk//EN", "BEGIN:VEVENT", `UID:${v.id}@motorwise-desk`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(s)}`, `DTEND:${f(e)}`, `SUMMARY:Viewing: ${c?.reg || ""}`, `LOCATION:${loc}`, "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Viewing", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n"), "viewing.ics", "text/calendar"); };
      $("#del").onclick = async () => { if (!confirm("Cancel this viewing?")) return; await S.store.remove("viewings", id); location.hash = "#leads/viewings"; };
    },
  };
}

/* ---------------- Money ---------------- */
const moneyTabs = cur => [["money", "Accounts"], ["cash", "Cash in & out"], ["planner", "Planner"]].map(([k, l]) => `<a role="tab" href="#${k}" aria-pressed="${k === cur}">${l}</a>`).join("");

// Cash in & out: every payment recorded, money in vs money out, by month and all time.
const OUT_TYPES = ["purchase", "expense", "overhead", "refund", "sor_payout"];
const CASH_LABEL = { purchase: "Cars bought", expense: "Car costs", overhead: "Overheads", refund: "Refunds", sor_payout: "Paid to SOR owners", deposit: "Deposits", part_payment: "Part-payments", balance: "Balances" };
async function cashScreen() {
  const [txs, carsL] = await Promise.all([S.store.list("transactions"), S.store.list("cars")]);
  const carById = Object.fromEntries(carsL.map(c => [c.id, c]));
  const rows = txs.filter(t => IN_TYPES.includes(t.type) || OUT_TYPES.includes(t.type)).map(t => ({ ...t, amt: Number(t.amount) || 0, inn: IN_TYPES.includes(t.type), m: (t.date || t.created_at || "").slice(0, 7) }));
  const tot = list => { const i = list.filter(r => r.inn).reduce((a, r) => a + r.amt, 0), o = list.filter(r => !r.inn).reduce((a, r) => a + r.amt, 0); return { i, o, n: i - o }; };
  const thisM = todayISO().slice(0, 7);
  const all = tot(rows), mon = tot(rows.filter(r => r.m === thisM));
  const months = [...new Set(rows.map(r => r.m).filter(Boolean))].sort().reverse();
  const box = (title, t) => `<div class="panel cashbox"><h2>${title}</h2>
    <div class="cashrow"><div><span class="k">Money in</span><b class="in">${money(t.i)}</b></div><div><span class="k">Money out</span><b class="out">${money(t.o)}</b></div></div>
    <div class="cashnet ${t.n < 0 ? "neg" : ""}"><span>Net</span><b>${t.n < 0 ? "−" : "+"}${money(Math.abs(t.n))}</b></div></div>`;
  const split = list => { const g = {}; list.forEach(r => { const k = r.type === "expense" && r.category ? r.category : CASH_LABEL[r.type] || r.type; g[k] = (g[k] || 0) + r.amt; }); return Object.entries(g).sort((a, b) => b[1] - a[1]); };
  const mRows = rows.filter(r => r.m === thisM);
  const list = (items, cls) => items.length ? items.map(([k, v]) => `<div class="row between"><span>${esc(k)}</span><b class="${cls}">${money(v)}</b></div>`).join("") : `<p class="muted">Nothing yet this month.</p>`;
  const maxM = Math.max(1, ...months.map(m => { const t = tot(rows.filter(r => r.m === m)); return Math.max(t.i, t.o); }));
  const carTxt = r => { const c = carById[r.car_id]; return c ? `${c.stock_id ? c.stock_id + " " : ""}${[c.make, c.model].filter(Boolean).join(" ")}` : ""; };
  const recent = [...mRows].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return {
    title: "Cash in & out",
    html: `<div class="cashpage"><div class="chips seg" role="tablist" style="margin-bottom:12px">${moneyTabs("cash")}</div>
    <div class="grid2 cashgrid">${box(new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" }), mon)}${box("All time", all)}</div>
    <div class="panel"><h2>Month by month</h2>${months.length ? `<div class="mbars">${months.map(m => { const t = tot(rows.filter(r => r.m === m)); return `<div class="mrow"><span class="ml">${monthLabel(m)}</span>
      <div class="mb"><i class="in" style="width:${(t.i / maxM) * 100}%"></i><i class="out" style="width:${(t.o / maxM) * 100}%"></i></div>
      <span class="mv"><span class="in">+${money(t.i)}</span> <span class="out">−${money(t.o)}</span> <b class="${t.n < 0 ? "out" : "in"}">${t.n < 0 ? "−" : "+"}${money(Math.abs(t.n))}</b></span></div>`; }).join("")}</div>
      <table class="t"><thead><tr><th>Month</th><th class="r">In</th><th class="r">Out</th><th class="r">Net</th></tr></thead><tbody>${months.map(m => { const t = tot(rows.filter(r => r.m === m)); return `<tr><td>${monthLabel(m)}</td><td class="r">${money(t.i)}</td><td class="r">${money(t.o)}</td><td class="r ${t.n < 0 ? "out" : "in"}"><b>${t.n < 0 ? "−" : ""}${money(Math.abs(t.n))}</b></td></tr>`; }).join("")}
      <tr class="tot"><td><b>All time</b></td><td class="r"><b>${money(all.i)}</b></td><td class="r"><b>${money(all.o)}</b></td><td class="r ${all.n < 0 ? "out" : "in"}"><b>${all.n < 0 ? "−" : ""}${money(Math.abs(all.n))}</b></td></tr></tbody></table>` : `<p class="muted">No payments recorded yet.</p>`}</div>
    <div class="grid2"><div class="panel"><h2>In this month</h2>${list(split(mRows.filter(r => r.inn)), "in")}</div><div class="panel"><h2>Out this month</h2>${list(split(mRows.filter(r => !r.inn)), "out")}</div></div>
    <div class="panel"><h2>Every payment this month</h2>${recent.length ? `<table class="t"><tbody>${recent.map(r => `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.type === "expense" && r.category ? r.category : CASH_LABEL[r.type] || r.type)}${carTxt(r) ? `<div class="muted small">${esc(carTxt(r))}</div>` : ""}</td><td class="r ${r.inn ? "in" : "out"}"><b>${r.inn ? "+" : "−"}${money(r.amt)}</b></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Nothing yet this month.</p>`}</div>
    <p class="muted small">Money in is deposits, part-payments and balances taken. Money out is cars bought, car costs, overheads, refunds and payments to sale-or-return owners. This is cash moved, not profit: profit is on the Accounts tab.</p></div>`,
  };
}

async function moneyScreen(period = "month") {
  const [carsL, txs] = await Promise.all([S.store.list("cars"), S.store.list("transactions")]);
  const M = accountsModel(carsL, txs, period);
  const { s, months, val, sold, sor, proj, pa, a, hist } = M;
  const carById = Object.fromEntries(carsL.map(c => [c.id, c]));
  const recent = [...txs].sort((x, y) => (y.date || "").localeCompare(x.date || "")).slice(0, 15);
  const bars = (list, key, cls = "") => { const max = Math.max(1, ...list.map(x => Math.abs(x[key]))); return `<div class="bars">${list.map(x => `<div title="${monthLabel(x.key)}: ${money(x[key])}"><b>${x[key] ? money(x[key]) : ""}</b><i class="${cls} ${x[key] < 0 ? "neg" : ""}" style="height:${Math.max(2, Math.round(Math.abs(x[key]) / max * 100))}%"></i><small>${monthLabel(x.key).split(" ")[0]}</small></div>`).join("")}</div>`; };
  const tl = { purchase: "Bought", expense: "Cost", overhead: "Overhead", deposit: "Deposit in", part_payment: "Part-payment in", balance: "Balance in", refund: "Refund out", sor_payout: "Paid to owner (SOR)" };
  const sec = (id, title, sub, body, open) => `<details class="panel acc" id="${id}" ${open || secOpen(id) ? "open" : ""}><summary><h2>${title}</h2><span class="muted">${sub}</span></summary>${body}</details>`;
  const carCell = c => `<a href="#money-car/${c.id}">${c.stock_id ? `<b>${esc(c.stock_id)}</b> ` : ""}<span class="plate sm">${esc(c.reg)}</span> ${esc([c.make, c.model].filter(Boolean).join(" "))}</a>`;
  return {
    title: "Accounts",
    html: `<div class="chips seg" role="tablist" style="margin-bottom:12px">${moneyTabs("money")}</div>
    <div class="row between" style="flex-wrap:wrap;gap:8px"><div class="chips" role="group" aria-label="Period">${[["month", "This month"], ["last", "Last month"], ["year", "This year"], ["all", "All time"]].map(([k, l]) => `<button aria-pressed="${k === period}" data-p="${k}">${l}</button>`).join("")}</div>
      <div class="btns" style="margin:0"><button class="btn primary" id="pdf">Download accounts PDF</button><button class="btn" id="exp">Spreadsheets for accountant</button></div></div>
    ${(() => { const rows = val.rows; const cnt = rows.filter(r => r.margin != null); const waiting = cnt.reduce((t, r) => t + r.margin, 0);
      return `<div class="kpis big4">
      <div class="kpi hero"><span class="k">Profit · ${esc(M.periodLabel)}</span><span class="v ${s.netProfit < 0 ? "neg" : ""}">${money(s.netProfit)}</span><span class="muted">${s.soldCount} car${s.soldCount === 1 ? "" : "s"} sold${s.soldCount ? ` · ${money(s.grossProfit / s.soldCount)} a car` : ""}${s.overheads ? ` · after ${money(s.overheads)} overheads` : ""}</span></div>
      <div class="kpi"><span class="k">Owed to you</span><span class="v">${money(s.owed)}</span><span class="muted">${s.owed ? "still to collect" : "all paid"}</span></div>
      <div class="kpi"><span class="k">Money in stock</span><span class="v">${money(val.cost)}</span><span class="muted">${rows.length} car${rows.length === 1 ? "" : "s"}, spent so far</span></div>
      <div class="kpi"><span class="k">Profit waiting in stock</span><span class="v">${money(waiting)}</span><span class="muted">if they all sell at asking</span></div>
    </div>
    ${sor.owedOwners ? `<div class="flag red">You owe sale-or-return owners ${money(sor.owedOwners)}. That's their money: pay it over and record it on the car.</div>` : ""}
    <section class="panel"><div class="row between"><h2>Your stock</h2><span class="muted">${money(val.asking)} if all sold</span></div>
      <div style="overflow-x:auto;margin:0 -16px"><table class="t"><thead><tr><th>Car</th><th class="r">Asking</th><th class="r">Cost</th><th class="r">Profit</th><th class="r">Days</th></tr></thead><tbody>
      ${[...rows].sort((a, b) => (b.margin ?? -1e9) - (a.margin ?? -1e9)).map(r => `<tr><td>${carCell(r.car)} ${r.sor ? sorTag(r.car) : ""}${r.noCost && !r.sor ? `<div class="muted">No purchase price yet</div>` : ""}</td><td class="r">${r.asking ? money(r.asking) : "Not set"}</td><td class="r">${money(r.cost)}</td><td class="r ${r.margin < 0 ? "neg" : ""}"><b>${r.margin != null ? money(r.margin) : "–"}</b></td><td class="r ${r.days > 60 ? "neg" : ""}">${r.days}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">No cars in stock.</td></tr>`}
      </tbody></table></div>
      <p class="muted">Profit = asking price minus what the car has cost so far (buying it plus prep). Days in red = over 60 days.</p></section>`; })()}
    ${(() => { const first = months.findIndex(m => m.sold || m.cashIn || m.cashOut || m.overheads); const act = first < 0 ? [] : months.slice(first);
      return sec("acc-month", "Profit by month", act.length ? `best: ${monthLabel([...act].sort((a, b) => b.net - a.net)[0].key)}` : "nothing yet", act.length ? `${bars(act, "net")}
      <div style="overflow-x:auto;margin:8px -16px 0"><table class="t"><thead><tr><th>Month</th><th class="r">Cars sold</th><th class="r">Takings</th><th class="r">Profit</th></tr></thead><tbody>
      ${[...act].reverse().map(m => `<tr><td>${monthLabel(m.key)}</td><td class="r">${m.sold}</td><td class="r">${money(m.revenue)}</td><td class="r ${m.net < 0 ? "neg" : ""}"><b>${money(m.net)}</b></td></tr>`).join("")}
      </tbody></table></div>
      <p class="muted">Profit counts in the month a car sells, after overheads. The PDF and spreadsheets have the full breakdown for your accountant.</p>` : `<p class="muted">Sell a car and it shows here.</p>`); })()}
    ${sec("acc-sold", "Sold cars", `${sold.length} in ${M.periodLabel.toLowerCase()}`, `
      <div style="overflow-x:auto;margin:0 -16px"><table class="t"><thead><tr><th>Sold</th><th>Car</th><th class="r">Days to sell</th><th class="r">Sale price</th><th class="r">Cost</th><th class="r">Profit</th><th class="r">Owed</th></tr></thead><tbody>
      ${sold.map(r => `<tr><td>${fmtDate(r.car.sold_date)}</td><td>${carCell(r.car)} ${sorTag(r.car)}${r.car.sold_to_trade ? ` <span class="tag sample-t">Trade${r.car.trade_buyer ? ": " + esc(r.car.trade_buyer) : ""}</span>` : ""}</td><td class="r">${r.days ?? "–"}</td><td class="r">${money(r.f.salePrice + r.f.delivery)}</td><td class="r">${money(r.f.cost)}</td><td class="r ${r.f.profit < 0 ? "neg" : ""}"><b>${money(r.f.profit)}</b></td><td class="r">${r.f.owed ? money(r.f.owed) : "Paid"}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">No cars sold in this period.</td></tr>`}
      </tbody></table></div>`)}
    ${!sor.rows.length ? "" : sec("acc-sor", "Sale or return", sor.rows.length ? `${sor.held} held · ${money(sor.commission)} commission · ${money(sor.owedOwners)} owed to owners` : "none yet", sor.rows.length ? `
      <div style="overflow-x:auto;margin:0 -16px"><table class="t"><thead><tr><th>Car</th><th>Owner</th><th>Status</th><th class="r">Owner's share</th><th class="r">Sold for</th><th class="r">Commission</th><th class="r">Your costs</th><th class="r">Owed to owner</th></tr></thead><tbody>
      ${sor.rows.map(r => `<tr><td>${carCell(r.car)}</td><td>${esc(r.owner)}${r.car.sor_phone ? `<div class="muted">${esc(r.car.sor_phone)}</div>` : ""}</td><td>${r.sold ? "Sold" : r.status === "returned" ? "Returned" : `In stock ${r.days}d${r.until ? `<div class="muted">to ${fmtDate(r.until)}</div>` : ""}`}</td><td class="r">${money(r.payout)}</td><td class="r">${r.sold ? money(r.salePrice) : "–"}</td><td class="r">${r.sold ? money(r.commission) : "–"}</td><td class="r">${money(r.costs)}</td><td class="r">${r.owedOwner ? `<b>${money(r.owedOwner)}</b>` : r.sold ? "Paid" : "–"}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="muted">The owner's share is their money. Once the car sells you owe it to them until you record the payment (open the car and tap <b>Record payment to owner</b>). Your profit on these cars is the commission less your costs.</p>` : `<p class="muted">To sell a car for someone else, tick <b>Sale or return</b> when you add it and enter what the owner gets when it sells.</p>`)}
    ${sec("acc-cash", "Money in and out", "latest 15 · add overheads here", `<div class="list" style="margin:0 -16px">${recent.map(t => `<button data-tx="${t.id}"><div class="grow"><div class="t">${tl[t.type] || t.type}${t.category ? ": " + esc(t.category) : ""}</div><div class="s">${fmtDate(t.date)}${t.car_id && carById[t.car_id] ? " · " + esc(carById[t.car_id].stock_id || carById[t.car_id].reg) : ""}${t.note ? " · " + esc(t.note) : ""}</div></div><span class="num">${IN_TYPES.includes(t.type) ? "+" : "−"}${money2(t.amount)}</span></button>`).join("") || `<div class="empty">Nothing recorded yet.</div>`}</div>
      <div class="btns"><button class="btn" id="ovh">Add overhead</button></div>`)}
    ${S.settings.vat_treatment !== "not_registered" ? `<div class="flag">VAT figures are estimates. Your accountant should confirm.</div>` : ""}`,
    mount() {
      $$("[data-p]").forEach(b => b.onclick = () => location.hash = `#money/${b.dataset.p}`);
      $$("details.acc").forEach(d => d.ontoggle = () => secSave(d.id, d.open));
      $("#ovh").onclick = () => txSheet({ type: "overhead" });
      $$("[data-tx]").forEach(b => b.onclick = () => txSheet(txs.find(t => t.id === b.dataset.tx)));
      if ($("#pa")) $("#pa").onchange = async e => { const d = formData(e.currentTarget); await S.store.update("settings", S.settings.id, { projection: { ...pa, ...d }, forecast: { ...a, days_to_sell: Number(d.days_to_sell) || a.days_to_sell, monthly_overheads: Number(d.monthly_overheads) || 0 } }); render(); };
      $("#exp").onclick = () => exportSheet();
      $("#pdf").onclick = async () => { const b = $("#pdf"); b.disabled = true; b.textContent = "Making PDF…"; try { const { buildAccountsPdf } = await import("./report.js"); const blob = await buildAccountsPdf({ ...M, biz: S.settings }); await saveOrShare(new File([blob], `Motorwise-accounts-${todayISO()}.pdf`, { type: "application/pdf" }), `Motorwise-accounts-${todayISO()}.pdf`); } catch (e) { console.error(e); toast("Couldn't make the PDF: " + e.message, true); } b.disabled = false; b.textContent = "Download accounts PDF"; };
    },
  };
}
const secOpen = id => { try { return localStorage.getItem("mw-sec-" + id) === "1"; } catch { return false; } };
const secSave = (id, open) => { try { localStorage.setItem("mw-sec-" + id, open ? "1" : "0"); } catch { } };
function accountsModel(carsL, txs, period) {
  const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
  const ranges = { month: [new Date(y, m, 1), new Date(y, m + 1, 0)], last: [new Date(y, m - 1, 1), new Date(y, m, 0)], year: [new Date(y, 0, 1), new Date(y, 11, 31)], all: [null, null] };
  const labels = { month: now.toLocaleDateString("en-GB", { month: "long", year: "numeric" }), last: new Date(y, m - 1, 15).toLocaleDateString("en-GB", { month: "long", year: "numeric" }), year: `${y}`, all: "All time" };
  const [fromD, toD] = ranges[period] || ranges.month; const iso = d => d ? new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) : null;
  const from = iso(fromD), to = iso(toD);
  const real = carsL.filter(c => !c.sample);
  const s = summary(real, txs, S.settings, from, to);
  const a = { days_to_sell: 30, discount_pct: 0, monthly_overheads: 0, horizon_days: 90, ...(S.settings.forecast || {}) };
  const pa = { months: 6, monthly_overheads: a.monthly_overheads, ...(S.settings.projection || {}) };
  const val = stockValuation(real, txs, S.settings);
  const sold = soldRows(real, txs, S.settings, from, to);
  const sor = sorStatement(real, txs, S.settings);
  const proj = projection(real, txs, S.settings, pa);
  const fc = forecast(real.filter(c => !OUT.includes(c.status)), txs, S.settings, a);
  const avgAge = val.rows.length ? Math.round(val.rows.reduce((t, r) => t + r.days, 0) / val.rows.length) : 0;
  const salesTotal = sold.reduce((t, r) => t + r.f.salePrice + r.f.delivery, 0);
  const hist = avgDaysToSell(real);
  const avgSell = sold.filter(r => r.days != null);
  const kpis = [["Sales", money(salesTotal), `${s.soldCount} car${s.soldCount === 1 ? "" : "s"} sold`], ["Gross profit", money(s.grossProfit), s.soldCount ? `${money(s.grossProfit / s.soldCount)} per car` : ""], ["Overheads", money(s.overheads), "rent, insurance etc."], ["Net profit", money(s.netProfit), "after overheads", s.netProfit < 0],
    ["Stock at cost", money(val.cost), `${val.rows.length} cars, ${money(val.asking)} asking`], ["Days in stock", avgAge, "average, current stock"], ["Days to sell", avgSell.length ? Math.round(avgSell.reduce((t, r) => t + r.days, 0) / avgSell.length) : "–", "average, cars sold"], ["Owed to you", money(s.owed), sor.owedOwners ? `${money(sor.owedOwners)} owed to SOR owners` : "balances on sold cars"]];
  return { s, months: monthly(real, txs, S.settings, 12), val, sold, sor, proj, pa, a, hist, forecast: fc, avgAge, salesTotal, kpis, periodLabel: labels[period] || labels.month, from, to };
}

async function moneyCar(id) {
  const [c, txs] = await Promise.all([S.store.get("cars", id), S.store.list("transactions")]);
  const f = carFigures(c, txs, S.settings);
  const mine = txs.filter(t => t.car_id === id).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  return {
    title: c.reg, back: "#money",
    html: `<section class="panel"><h1>${esc(carTitle(c))}</h1><p class="muted">${stageLabel(CAR_STAGES, c.status)} · in stock ${ageDays(c)} days</p>
      <div class="calc">
        ${f.sold ? `<div class="l"><span>Sold for</span><span class="num">${money2(f.salePrice)}</span></div>` : ""}
        <div class="l"><span>− Purchase price</span><span class="num">${money2(f.purchase)}</span></div>
        <div class="l"><span>− Costs (${mine.filter(t => t.type === "expense").length})</span><span class="num">${money2(f.expenses)}</span></div>
        ${f.refunds ? `<div class="l"><span>− Refunds</span><span class="num">${money2(f.refunds)}</span></div>` : ""}
        <div class="l tot"><span>${f.sold ? "Profit on this car" : "Cash tied up"}</span><span class="num">${money2(f.sold ? f.profit : f.cashTied)}</span></div>
        ${f.vat != null ? `<div class="l"><span>VAT estimate (${S.settings.vat_treatment === "margin_scheme" ? "margin ÷ 6" : "price ÷ 6"})</span><span class="num">${money2(f.vat)}</span></div>` : ""}
      </div>
      ${f.sold ? `<div class="calc"><div class="l"><span>Customer has paid</span><span class="num">${money2(f.received - f.refunds)}</span></div>${f.px ? `<div class="l"><span>Part exchange</span><span class="num">${money2(f.px)}</span></div>` : ""}<div class="l tot"><span>Still owed</span><span class="num">${money2(f.owed)}</span></div></div>` : ""}
      <p class="muted">Overheads (rent, insurance) are not split across cars. They come off the total on the Money screen.</p></section>
    <section class="panel tight"><div class="list">${mine.map(t => `<button data-tx="${t.id}"><div class="grow"><div class="t">${esc(t.type.replace("_", " "))}${t.category ? ": " + esc(t.category) : ""}</div><div class="s">${fmtDate(t.date)} · ${esc(t.method || "")}${t.receipt_path ? " · receipt" : ""}</div></div><span class="num">${money2(t.amount)}</span></button>`).join("")}</div></section>
    <div class="btns"><button class="btn" id="exp">Add cost</button>${f.sold ? `<button class="btn" id="pay">Record payment</button>` : `<button class="btn" id="dep">Take deposit</button>`}</div>
    ${f.sold ? `<button class="btn danger block" id="ref">Record refund</button>` : ""}`,
    mount() {
      $("#exp").onclick = () => txSheet({ car_id: id, type: "expense" });
      const p = $("#pay"); if (p) p.onclick = () => txSheet({ car_id: id, type: "balance" });
      const d = $("#dep"); if (d) d.onclick = () => txSheet({ car_id: id, type: "deposit" });
      const r = $("#ref"); if (r) r.onclick = () => txSheet({ car_id: id, type: "refund" });
      $$("[data-tx]").forEach(b => b.onclick = () => txSheet(mine.find(t => t.id === b.dataset.tx)));
    },
  };
}

function exportSheet() {
  const y = new Date().getFullYear();
  sheet(`<h2>Export for your accountant</h2><p class="muted">Spreadsheet files (CSV) that open in Excel, Numbers or Google Sheets.</p>
    <div class="btns"><label class="f">From<input class="i" id="ef" type="date" value="${y}-01-01"></label><label class="f">To<input class="i" id="et" type="date" value="${todayISO()}"></label></div>
    <button class="btn" data-e="money">All money in and out</button><button class="btn" data-e="cars">Cars with costs and profit</button><button class="btn" data-e="sales">Sales register (invoices)</button><button class="btn" data-close>Close</button>`, (el) => {
    $$("[data-e]", el).forEach(b => b.onclick = async () => {
      const from = $("#ef", el).value, to = $("#et", el).value; const [carsL, txs, issues, custs, hos] = await Promise.all(["cars", "transactions", "issues", "customers", "handovers"].map(t => S.store.list(t)));
      const carById = Object.fromEntries(carsL.map(c => [c.id, c])); const inR = d => (!from || d >= from) && (!to || d <= to);
      let rows, name;
      if (b.dataset.e === "money") { rows = [["Date", "Type", "Category", "Registration", "Amount", "Direction", "Method", "Note", "Receipt saved", "Sample"], ...txs.filter(t => inR(t.date || "")).sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, t.type, t.category || "", carById[t.car_id]?.reg || "", Number(t.amount).toFixed(2), IN_TYPES.includes(t.type) ? "In" : "Out", t.method, t.note || "", t.receipt_path ? "Yes" : "No", t.sample ? "SAMPLE" : ""])]; name = `motorwise-money-${from}-to-${to}.csv`; }
      if (b.dataset.e === "cars") { rows = [["Registration", "Vehicle", "Stage", "Bought", "Purchase", "Costs", "Sold", "Sale price", "Profit", "Owed", "VAT estimate", "Sample"], ...carsL.map(c => { const f = carFigures(c, txs, S.settings); return [c.reg, carTitle(c), c.status, c.purchase_date || "", f.purchase.toFixed(2), f.expenses.toFixed(2), c.sold_date || "", f.sold ? f.salePrice.toFixed(2) : "", f.sold ? f.profit.toFixed(2) : "", f.owed.toFixed(2), f.vat != null ? f.vat.toFixed(2) : "", c.sample ? "SAMPLE" : ""]; })]; name = `motorwise-stock-and-profit.csv`; }
      if (b.dataset.e === "sales") { rows = [["Document no.", "Kind", "Date", "Registration", "Customer", "Price", "Pack version", "Pack status", "SHA-256"], ...issues.filter(i => inR((i.issued_at || "").slice(0, 10))).sort((a, b) => a.issued_at.localeCompare(b.issued_at)).map(i => [i.number, i.kind, i.issued_at.slice(0, 10), carById[i.car_id]?.reg || "", (custs.find(c => c.id === i.customer_id) || {}).name || "", Number(i.price || 0).toFixed(2), i.version, (hos.find(x => x.id === i.handover_id) || {}).status || "", i.files?.[0]?.hash || ""])]; name = `motorwise-sales-register.csv`; }
      await downloadText(csv(rows), name);
    });
  });
}

/* ---------------- Handover ---------------- */
async function handover(id, step) {
  if (id === "new") {
    if (S.creating) return { title: "Handover", html: "" };
    S.creating = true;
    const leadId = location.hash.split("/")[3] || null;
    const cust0 = S.nextCustomer || null; S.nextCustomer = null;
    const h = await S.store.insert("handovers", { status: "draft", version: 1, car_id: step || null, customer_id: cust0, lead_id: leadId, sale_type: "on_premises", warranty: "none", checklist: {}, signatures: {}, started_by: S.user.email });
    setTimeout(() => S.creating = false, 1000);
    location.replace(`#handover/${h.id}/${step ? "customer" : "car"}`); return { title: "Handover", html: "" };
  }
  const h = await S.store.get("handovers", id); if (!h) return { title: "Not found", back: "#today", html: `<div class="empty">Handover not found.</div>` };
  if (h.status !== "draft") return handoverDone(h);
  const STEPS = ["car", "customer", "price", "checklist", "preview"];
  const st = STEPS.includes(step) ? step : "car"; const i = STEPS.indexOf(st);
  const bar = `<div class="steps" aria-label="Step ${i + 1} of 5">${STEPS.map((s, j) => `<i class="${j <= i ? "on" : ""}"></i>`).join("")}</div>`;
  const next = s => location.hash = `#handover/${id}/${s}`;
  const back = i ? `#handover/${id}/${STEPS[i - 1]}` : "#today";
  const titles = { car: "Choose the car", customer: "Customer", price: "Price and payments", checklist: "Checklist and signatures", preview: "Preview handover pack" };
  const v = await HSTEP[st](h, next);
  const keep = handover.last === id + st; handover.last = id + st;
  return { title: titles[st], back, keepScroll: keep, html: bar + v.html + (st === "car" ? `<button class="btn danger block" id="cancelho">Cancel this handover</button>` : ""), mount(r) { v.mount && v.mount(r); const c = $("#cancelho"); if (c) c.onclick = async () => { if (!confirm("Cancel this handover? Nothing has been issued.")) return; await S.store.remove("handovers", id); location.hash = "#today"; }; } };
}

const HSTEP = {
  async car(h, next) {
    const carsL = (await S.store.list("cars")).filter(c => c.status !== "sold");
    return {
      html: `<div class="panel tight"><div class="list">${carsL.map(c => `<button data-c="${c.id}" ${h.car_id === c.id ? 'style="background:var(--mint-l)"' : ""}><div class="grow"><div class="t"><span class="plate">${esc(c.reg)}</span> ${esc(carTitle(c))}</div><div class="s">${stageLabel(CAR_STAGES, c.status)} · ${c.asking_price ? money(c.asking_price) : "no price"}</div></div><span class="chev">›</span></button>`).join("") || `<div class="empty">No unsold cars. Add the car first.</div>`}</div></div>`,
      mount() { $$("[data-c]").forEach(b => b.onclick = async () => { const c = carsL.find(x => x.id === b.dataset.c); await S.store.update("handovers", h.id, { car_id: c.id, price: h.price || c.asking_price, mileage: h.mileage || c.mileage, keys: h.keys ?? c.keys, faults_disclosed: h.faults_disclosed ?? c.known_faults }); next("customer"); }); },
    };
  },
  async customer(h, next) {
    const [custs, leadsL, carsL] = await Promise.all([S.store.list("customers"), S.store.list("leads"), S.store.list("cars")]);
    const c = carsL.find(x => x.id === h.car_id);
    if (c && h.price == null) await S.store.update("handovers", h.id, { price: c.asking_price, mileage: c.mileage, keys: c.keys, faults_disclosed: c.known_faults });
    const cu = custs.find(x => x.id === h.customer_id) || {};
    const lead = leadsL.find(x => x.id === h.lead_id) || (c ? leadsL.filter(x => x.car_id === c.id && !["sold", "closed"].includes(x.stage)).sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))[0] : null);
    const pre = cu.id ? cu : lead ? { name: lead.name, phone: lead.phone, email: lead.email } : {};
    return {
      html: `${c ? `<p class="row"><span class="plate">${esc(c.reg)}</span>${esc(carTitle(c))}</p>` : ""}
      ${lead && !cu.id ? `<div class="flag ok">Filled in from the lead for ${esc(lead.name)}. Check it's right.</div>` : ""}
      <form class="panel" id="f">
        <label class="f">Full name<input class="i" name="name" required value="${esc(pre.name)}" autocomplete="off"></label>
        <label class="f">Address<textarea class="i" name="address" style="min-height:72px" required>${esc(pre.address)}</textarea></label>
        <div class="btns"><label class="f">Postcode<input class="i" name="postcode" value="${esc(pre.postcode)}" autocapitalize="characters" required></label><label class="f">Phone<input class="i" name="phone" type="tel" value="${esc(pre.phone)}"></label></div>
        <label class="f">Email <span class="hint">to send the pack</span><input class="i" name="email" type="email" value="${esc(pre.email)}"></label>
        <p class="muted">Customer details are private to the two of you and only appear in their own pack.</p>
        <button class="btn primary block">Next: price and payments</button>
      </form>`,
      mount() {
        postcodeFinder($("#f"));
        $("#f").onsubmit = async e => { e.preventDefault(); const d = formData(e.target); d.postcode = d.postcode.toUpperCase(); let cid = h.customer_id; if (cid) await S.store.update("customers", cid, d); else cid = (await S.store.insert("customers", { ...d, lead_id: lead?.id || null })).id; await S.store.update("handovers", h.id, { customer_id: cid, lead_id: lead?.id || h.lead_id || null }); next("price"); };
      },
    };
  },
  async price(h, next) {
    const [c, txs] = await Promise.all([S.store.get("cars", h.car_id), S.store.list("transactions")]);
    const pays = txs.filter(t => t.car_id === h.car_id && [...IN_TYPES, "refund"].includes(t.type));
    const paid = pays.reduce((s, t) => s + (t.type === "refund" ? -1 : 1) * Number(t.amount), 0);
    if (!h.warranty && Number(h.price || c.price) > 1500) { h.warranty = "free3"; await S.store.update("handovers", h.id, { warranty: "free3", warranty_price: 0 }); }
    const bal = (Number(h.price) || 0) + (Number(h.delivery_fee) || 0) + wPrice(h) - (Number(h.px_value) || 0) - paid;
    const warrantyOk = (await S.store.list("templates")).some(t => t.key === "warranty" && t.status === "approved");
    return {
      html: `<form class="panel" id="f">
        <label class="f">Agreed price (£)<input class="i" name="price" type="number" inputmode="decimal" step="0.01" required value="${esc(h.price)}"></label>
        <div class="btns"><label class="f">Mileage at handover<input class="i" name="mileage" type="number" value="${esc(h.mileage)}"></label><label class="f">Keys<input class="i" name="keys" type="number" value="${esc(h.keys)}"></label></div>
        <div class="btns"><label class="f">Delivery charge (£) <span class="hint">blank if collecting</span><input class="i" name="delivery_fee" type="number" inputmode="decimal" step="0.01" value="${esc(h.delivery_fee)}"></label><label class="f">Handover date <span class="hint">collection or delivery</span><input class="i" name="delivery_date" type="date" value="${esc(h.delivery_date)}"></label></div>
        <label class="f">Delivery address <span class="hint">blank = customer's address</span><input class="i" name="delivery_address" value="${esc(h.delivery_address)}"></label>
        <label class="f">How was the sale agreed?<select class="i" name="sale_type">
          <option value="on_premises" ${h.sale_type === "on_premises" ? "selected" : ""}>In person at Mortimer Road Trading Centre</option>
          <option value="distance" ${h.sale_type === "distance" ? "selected" : ""}>Remotely (phone, WhatsApp, online) without visiting</option>
          <option value="off_premises" ${h.sale_type === "off_premises" ? "selected" : ""}>In person, away from our site</option></select>
          <span class="hint">Remote and off-site sales give the buyer extra cancellation rights. The pack adds that information.</span></label>
        <fieldset class="f wpick"><legend>Warranty${warrantyOk ? "" : ` <span class="hint">approve the warranty wording in Admin first</span>`}</legend>
          ${Object.entries(WARRANTY_PLANS).map(([k, p]) => `<label class="wopt${wKey(h) === k ? " on" : ""}${k === "plus12" ? " rec" : ""}"><input type="radio" name="warranty" value="${k}" ${wKey(h) === k ? "checked" : ""} ${k !== "none" && !warrantyOk ? "disabled" : ""}><span class="wn">${k === "none" ? "No warranty" : k === "free3" ? "3 months" : p.short.split(",")[0]}</span><span class="wm">${p.months ? p.months + " months" : "–"}</span><span class="wpz">${k === "none" ? "" : p.price ? money(p.price) : "Free"}</span>${k === "plus12" ? `<span class="wtag">Recommended</span>` : ""}</label>`).join("")}
          <span class="hint">${wKey(h) === "essential6" ? "Upgrade to Plus: double the cover for £50 more." : Number(h.price) > 1500 ? "3 months is free on cars over £1,500. Offer the upgrade." : "Cars at £1,500 or under don't get the free 3 months."}</span>
        </fieldset>
        <details ${h.px_value ? "open" : ""}><summary class="btn block">Part exchange</summary><div class="btns" style="margin-top:12px"><label class="f">PX registration<input class="i" name="px_reg" value="${esc(h.px_reg)}" autocapitalize="characters"></label><label class="f">PX value (£)<input class="i" name="px_value" type="number" value="${esc(h.px_value)}"></label></div><label class="f" style="margin-top:12px">PX vehicle<input class="i" name="px_desc" value="${esc(h.px_desc)}" placeholder="e.g. 2008 Ford Focus"></label></details>
      </form>
      <section class="panel"><h2>Payments</h2>
        ${pays.length ? pays.map(p => `<div class="row between"><span>${fmtDate(p.date)} · ${esc(p.type.replace("_", "-"))} · ${esc(p.method)}</span><span class="num">${p.type === "refund" ? "−" : ""}${money2(p.amount)}</span></div>`).join("") : `<p class="muted">No payments yet.</p>`}
        <div class="calc"><div class="l"><span>Price</span><span class="num">${money2(h.price)}</span></div>${Number(h.delivery_fee) ? `<div class="l"><span>+ Delivery</span><span class="num">${money2(h.delivery_fee)}</span></div>` : ""}${wPrice(h) ? `<div class="l"><span>+ Warranty (${esc(wPlan(h).short)})</span><span class="num">${money2(wPrice(h))}</span></div>` : ""}${h.px_value ? `<div class="l"><span>− Part exchange</span><span class="num">${money2(h.px_value)}</span></div>` : ""}<div class="l"><span>− Paid</span><span class="num">${money2(paid)}</span></div><div class="l tot"><span>Balance</span><span class="num">${money2(bal)}</span></div></div>
        <div class="btns"><button class="btn" data-pay="balance">Balance paid</button><button class="btn" data-pay="part_payment">Part-payment</button></div>
      </section>
      <button class="btn primary block" id="go">Next: checklist</button>`,
      mount() {
        const f = $("#f"); const save = async () => { const d = formData(f); d.px_reg = plateFmt(d.px_reg); if (d.warranty) d.warranty_price = (WARRANTY_PLANS[d.warranty] || WARRANTY_PLANS.none).price; await S.store.update("handovers", h.id, d); return d; };
        f.onchange = async () => { await save(); render(); };
        $$("[data-pay]").forEach(b => b.onclick = async () => { await save(); txSheet({ car_id: h.car_id, type: b.dataset.pay, amount: b.dataset.pay === "balance" && bal > 0 ? Math.round(bal * 100) / 100 : "", method: "bank", note: "Payment at handover" }); });
        $("#go").onclick = async () => { const d = await save(); if (!d.price) return toast("Enter the agreed price", true); next("checklist"); };
      },
    };
  },
  async checklist(h, next) {
    const c = await S.store.get("cars", h.car_id); const ver = `Pack v${h.version}`;
    const sig = h.signatures || {};
    return {
      html: `<section class="panel"><h2>Faults told to the buyer</h2><textarea class="i" id="faults">${esc(h.faults_disclosed ?? c.known_faults ?? "")}</textarea><p class="muted">This exact text goes in the faults box on the order form they sign. Be thorough: anything listed here can't be claimed for later. Write "None known" if there are none.</p></section>
      <section class="panel"><h2>Checklist</h2>${CHECKLIST.map(it => `<label class="row" style="min-height:44px"><input type="checkbox" data-ck="${it.key}" ${h.checklist?.[it.key] ? "checked" : ""} style="width:24px;height:24px;accent-color:var(--teal)"><span>${it.label}</span></label>`).join("")}</section>
      <section class="panel"><h2>Customer signs</h2><p class="small">${esc(ACK)}</p><button type="button" class="btn block" id="showtcs">Let the customer read the terms</button><p class="muted">Their signature goes on the order form and the terms and conditions.</p>
        ${sig.customer ? `<div class="flag ok">Signed by ${esc(sig.customer.name)} · ${fmtDT(sig.customer.at)} · ${esc(sig.customer.doc_version)}</div><button class="btn" data-re="customer">Sign again</button>` : `<canvas class="sig" id="sc" aria-label="Customer signature"></canvas><div class="btns"><button class="btn" data-clr="sc">Clear</button><button class="btn primary" data-sign="customer">Save signature</button></div>`}
      </section>
      <section class="panel"><h2>${esc(S.user.name)} signs for ${esc(S.settings.trading_name)}</h2>
        ${sig.staff ? `<div class="flag ok">Signed by ${esc(sig.staff.name)} · ${fmtDT(sig.staff.at)} · ${esc(sig.staff.doc_version)}</div><button class="btn" data-re="staff">Sign again</button>` : `<canvas class="sig" id="ss" aria-label="Your signature"></canvas><div class="btns"><button class="btn" data-clr="ss">Clear</button><button class="btn primary" data-sign="staff">Save signature</button></div>`}
      </section>
      <button class="btn primary block" id="go">Next: preview pack</button>`,
      mount() {
        const pads = {}; if ($("#sc")) pads.customer = signaturePad($("#sc")); if ($("#ss")) pads.staff = signaturePad($("#ss"));
        $$("[data-clr]").forEach(b => b.onclick = () => pads[b.dataset.clr === "sc" ? "customer" : "staff"].clear());
        $("#faults").onchange = e => S.store.update("handovers", h.id, { faults_disclosed: e.target.value });
        $$("[data-ck]").forEach(cb => cb.onchange = async () => { const cur = await S.store.get("handovers", h.id); await S.store.update("handovers", h.id, { checklist: { ...(cur.checklist || {}), [cb.dataset.ck]: cb.checked } }); });
        $$("[data-sign]").forEach(b => b.onclick = async () => {
          const role = b.dataset.sign; const pad = pads[role]; if (pad.isEmpty()) return toast("Sign in the box first", true);
          const blob = await pad.toBlob(); const path = `handovers/${h.id}/sig-${role}-${Date.now()}.png`; await S.store.putFile(path, blob);
          const cu = await S.store.get("customers", h.customer_id); const cur = await S.store.get("handovers", h.id);
          const rec = { name: role === "customer" ? cu?.name : S.user.name, email: role === "staff" ? S.user.email : undefined, at: nowIso(), path, doc_version: ver, device: /iPhone|iPad/.test(navigator.userAgent) ? "iPhone" : "this device" };
          await S.store.update("handovers", h.id, { signatures: { ...(cur.signatures || {}), [role]: rec } }); await audit("signed", { handover_id: h.id, role, doc_version: ver }); toast("Signature saved"); render();
        });
        $$("[data-re]").forEach(b => b.onclick = async () => { const cur = await S.store.get("handovers", h.id); const s = { ...(cur.signatures || {}) }; delete s[b.dataset.re]; await S.store.update("handovers", h.id, { signatures: s }); render(); });
        $("#go").onclick = async () => { await S.store.update("handovers", h.id, { faults_disclosed: $("#faults").value }); next("preview"); };
        $("#showtcs").onclick = async () => { const t = (await S.store.list("templates")); const get = k => t.find(x => x.key === k); const parts = [get("tcs"), h.sale_type !== "on_premises" ? get("distance_rights") : null].filter(Boolean); sheet(`<h2>Terms and conditions of sale</h2>${parts.map(x => x.body.replace(/\{(\w+)\}/g, (_, k) => S.settings[k] || "").split("\n").map(l => `<p class="small">${esc(l)}</p>`).join("")).join("")}<button class="btn primary" data-close>Done reading</button>`); };
      },
    };
  },
  async preview(h) {
    const ctx = await packContext(h, { preview: true });
    const flags = packFlags(ctx);
    const blob = await buildPdf(ctx, DOCS.map(d => d.key));
    const url = URL.createObjectURL(blob);
    const blockers = flags.filter(f => f.block);
    const email = ctx.customer.email; const canEmail = S.mode === "github" && email;
    return {
      html: `${flags.map(f => `<div class="flag ${f.block ? "red" : ""}"><div>${f.text}</div>${f.fix || ""}</div>`).join("") || `<div class="flag ok">Everything needed is in place.</div>`}
      <section class="panel"><div class="row between"><h2>Handover pack</h2><a class="small" href="${url}" target="_blank" rel="noopener">Open full screen</a></div>
      <iframe class="pack-frame" src="${url}" title="Handover pack preview"></iframe>
      <p class="muted">Contains: ${DOCS.map(d => d.name).join(", ")}. Sent as one combined PDF plus each document separately.</p></section>
      ${await esignPanel(h, ctx, blockers)}
      <section class="panel"><h2>Send</h2>
        <p class="small">Sending gives this pack an invoice number, saves an exact copy, marks the car Sold and records the sale. It can't be undone, only corrected with a credit note.</p>
        <label class="f">Send by<select class="i" id="via">${canEmail ? `<option value="email">${h.signatures?.customer ? `Email to ${esc(email)}` : `Email to ${esc(email)} to sign online`}</option>` : ""}<option value="share">iPhone share sheet (WhatsApp, Mail, Messages, AirDrop)</option></select>${!canEmail ? `<span class="hint">${S.mode === "github" ? "No customer email. Add one on the customer step to email the pack." : "Sample mode: the share sheet opens, nothing goes to a real customer unless you choose them."}</span>` : ""}</label>
        <button class="btn primary block" id="send" ${blockers.length ? "disabled" : ""}>Issue and send pack</button>
        ${blockers.length ? `<p class="muted">Fix the red items above to send.</p>` : ""}
      </section>`,
      mount() {
        $$("[data-approve]").forEach(b => b.onclick = async () => { await approveTemplate(b.dataset.approve); render(); });
        mountEsign(h);
        const send = $("#send"); send.onclick = async () => { if (send.disabled) return; send.disabled = true; send.textContent = "Issuing…"; try { await issuePack(h.id, $("#via").value); } catch (e) { console.error(e); toast(e.message || "Could not issue the pack", true); send.disabled = false; send.textContent = "Issue and send pack"; } };
      },
    };
  },
};

// ---------- Remote e-signature ----------
const esignLink = e => `${location.origin}/sign/?r=${e.id}&t=${e.token}`;
const waNumber = p => { const d = String(p || "").replace(/\D/g, ""); return d.startsWith("0") ? "44" + d.slice(1) : d; };
const esignMsg = (e, cu) => `Hi ${(cu?.name || "").replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?\s+/i, "").split(" ")[0] || "there"}, here are your documents for the ${e.car_title} (${e.reg}) from ${S.settings.trading_name}. Please read them and sign here: ${esignLink(e)}  Any questions, call us on ${S.settings.phone || ""}.`;
async function esignFor(hid) { return (await S.store.list("esign")).filter(e => e.handover_id === hid && e.status !== "cancelled").sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))[0] || null; }
async function esignPanel(h, ctx, blockers) {
  if (h.signatures?.customer) return "";
  const e = await esignFor(h.id);
  const shareBtns = e => `${ctx.customer.email ? `<button class="btn primary block" id="es-mail">Email it to ${esc(ctx.customer.email)} from enquiries@</button>` : ""}<div class="btns">${ctx.customer.phone ? `<a class="btn primary" target="_blank" rel="noopener" href="https://wa.me/${waNumber(ctx.customer.phone)}?text=${encodeURIComponent(esignMsg(e, ctx.customer))}">WhatsApp</a>` : ""}${ctx.customer.email && false ? `<a class="btn" href="mailto:${esc(ctx.customer.email)}?subject=${encodeURIComponent(`Your documents to sign: ${e.order_no}`)}&body=${encodeURIComponent(esignMsg(e, ctx.customer))}">Email</a>` : ""}<button class="btn" id="es-copy">Copy link</button></div>`;
  if (e && e.status === "pending") return `<section class="panel"><div class="row between"><h2>Signing online</h2><span class="tag prepared">Waiting</span></div><p class="small">Link made ${fmtDT(e.created_at)}${e.emailed_at ? `, emailed ${fmtDT(e.emailed_at)}` : ""}. Works until ${fmtDT(e.expires_at)}. When ${esc(ctx.customer.name || "the customer")} signs, their signature drops into this pack automatically.</p>${shareBtns(e)}<div class="btns"><button class="btn" id="es-check">Check now</button><button class="btn danger" id="es-cancel">Cancel link</button></div></section>`;
  const noLive = S.mode !== "github";
  const stop = blockers.length ? "Fix the red items above first." : noLive ? "Online signing works when you're signed in live." : "";
  return `<section class="panel"><h2>Customer not here? Send it to sign online</h2><p class="small">They get an email from enquiries@ with a <b>Review and sign</b> button and a link to read the order form and terms on their phone, then sign with their finger. We record their name, signature, time, IP address and device, and the exact PDF they saw.</p>
    <button class="btn primary block" id="es-new" ${stop ? "disabled" : ""}>${ctx.customer.email ? `Email it to ${esc(ctx.customer.email)} to sign` : "Make a signing link"}</button>${stop ? `<p class="muted">${stop}</p>` : ""}</section>`;
}
function mountEsign(h) {
  const nb = $("#es-new"); if (nb) nb.onclick = async () => { nb.disabled = true; nb.textContent = "Sending…"; try { const cu = await S.store.get("customers", h.customer_id); if (cu?.email) toast(`Sent to ${await emailEsign(h.id)} to sign`); else await createEsign(h.id); render(); } catch (e) { console.error(e); toast(e.message || "Couldn't create the link", true); nb.disabled = false; nb.textContent = "Try again"; } };
  const em = $("#es-mail"); if (em) em.onclick = async () => {
    em.disabled = true; em.textContent = "Sending…";
    try { toast(`Emailed to ${await emailEsign(h.id)} from enquiries@`); render();
    } catch (err) { toast(err.message, true); em.disabled = false; em.textContent = "Try emailing again"; }
  };
  const cp = $("#es-copy"); if (cp) cp.onclick = async () => { const e = await esignFor(h.id); try { await navigator.clipboard.writeText(esignLink(e)); toast("Link copied"); } catch { prompt("Copy this link", esignLink(e)); } };
  const ck = $("#es-check"); if (ck) ck.onclick = async () => { ck.disabled = true; try { const n = await esignSync(); if (!n) toast("Not signed yet"); } catch (e) { toast(e.message, true); } render(); };
  const cc = $("#es-cancel"); if (cc) cc.onclick = async () => { if (!confirm("Cancel this signing link? It will stop working straight away.")) return; const e = await esignFor(h.id); await S.store.invoke("esign", { action: "cancel", id: e.id }).catch(() => { }); await S.store.update("esign", e.id, { status: "cancelled", cancelled_by: S.user.email }); await audit("esign_cancelled", { handover_id: h.id, esign_id: e.id }); render(); };
}
async function emailEsign(hid) {
  let e = await esignFor(hid); if (!e || e.status !== "pending") e = await createEsign(hid);
  const h = await S.store.get("handovers", hid), cu = await S.store.get("customers", h.customer_id);
  if (!cu?.email) throw new Error("No customer email. Add one first.");
  const pdf = await S.store.fileBlob(e.pdf_path);
  const r = await S.store.invoke("email", { kind: "esign", to: cu.email, name: cu.name, link: esignLink(e), order_no: e.order_no, car: e.car_title, reg: e.reg, balance: e.balance, attachments: pdf ? [{ filename: `${e.order_no}-to-sign.pdf`, content: await b64(pdf) }] : [] });
  await S.store.update("esign", e.id, { emailed_at: nowIso(), emailed_to: r.to }); await audit("esign_emailed", { esign_id: e.id, to: r.to });
  return r.to;
}
async function createEsign(hid) {
  let h = await S.store.get("handovers", hid);
  const invoiceNo = h.invoice_number || await S.store.nextInvoiceNumber();
  if (!h.invoice_number) { await S.store.update("handovers", hid, { invoice_number: invoiceNo }); h = await S.store.get("handovers", hid); }
  const ctx = await packContext(h, { invoiceNo, issuedAt: nowIso() });
  if (ctx.draft) throw new Error("Approve the terms wording first (Admin > Wording).");
  const pdf = await buildPdf(ctx, ["order", "tcs"]);
  const bytes = crypto.getRandomValues(new Uint8Array(24)); const token = [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
  const pdf_path = `esign/${token.slice(0, 10)}-${invoiceNo}.pdf`;
  await S.store.putFile(pdf_path, pdf);
  const del = Number(h.delivery_fee) || 0;
  const e = await S.store.insert("esign", { token, handover_id: hid, car_id: h.car_id, customer_id: h.customer_id, status: "pending", order_no: invoiceNo, customer_name: ctx.customer.name || "", car_title: carTitle(ctx.car), reg: ctx.car.reg, total: (Number(h.price) || 0) + del - (Number(h.px_value) || 0), balance: ctx.balance, delivery: del ? { fee: del, date: h.delivery_date || null } : null, pdf_path, pdf_sha256: await sha256(pdf), doc_version: `${invoiceNo} · v${h.version} · terms v${ctx.templates.tcs?.version || "?"}`, expires_at: new Date(Date.now() + 14 * 864e5).toISOString(), created_by: S.user.email });
  await audit("esign_sent", { handover_id: hid, esign_id: e.id, pdf_sha256: e.pdf_sha256 });
  if (S.store.flush) await S.store.flush();
  await uploadEsign(e, pdf);
  return e;
}
const b64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
async function uploadEsign(e, pdfBlob) {
  const pdf = pdfBlob || await S.store.fileBlob(e.pdf_path); if (!pdf) throw new Error("The PDF for this signing link is missing.");
  await S.store.invoke("esign", { action: "create", rec: e, pdf: await b64(pdf) });
  await S.store.update("esign", e.id, { uploaded: true });
}
// Uploads any link not yet on the signing service, then collects new signatures. Safe to run any time.
let esignBusy = false;
async function esignSync() {
  if (S.mode !== "github" || esignBusy) return 0; esignBusy = true;
  try {
    const pending = (await S.store.list("esign")).filter(e => e.status === "pending");
    for (const e of pending.filter(e => !e.uploaded)) await uploadEsign(e).catch(err => console.warn("esign upload", err));
    const live = pending;
    if (live.length) {
      const { items } = await S.store.invoke("esign", { action: "status", ids: live.map(e => e.id) });
      for (const it of items.filter(i => i.status === "signed" && i.signature)) {
        const sig_path = `esign/${it.id}-signature.png`;
        const bin = atob(it.signature), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        await S.store.putFile(sig_path, new Blob([u8], { type: "image/png" }));
        await S.store.update("esign", it.id, { status: "signed", signed_at: it.signed_at, signed_name: it.signed_name, ip: it.ip, user_agent: it.user_agent, sig_sha256: it.sig_sha256, sig_path });
      }
    }
    return await attachEsigns();
  } finally { esignBusy = false; }
}
// For a sale whose pack was issued before the customer signed: a signed copy (same order number) once they sign.
async function makeSignedPack(hid) {
  const h = await S.store.get("handovers", hid); const issue = await S.store.get("issues", h.issue_id); if (!issue || !h.signatures?.customer) return;
  const ctx = await packContext(h, { invoiceNo: issue.number, issuedAt: issue.issued_at });
  const es = h.signatures.customer.method === "esign" ? (await S.store.list("esign")).filter(e => e.handover_id === hid && e.status === "signed").sort((a, b) => (b.signed_at || "").localeCompare(a.signed_at || ""))[0] : null;
  if (es) ctx.esign = es;
  const blob = await buildPdf(ctx, ["letter", "order", "tcs", ...(es ? ["esigncert"] : [])]); const car = await S.store.get("cars", h.car_id);
  const name = `${issue.number}-${(car?.reg || "").replace(/ /g, "")}-signed.pdf`, path = `handovers/${hid}/signed/${name}`;
  await S.store.putFile(path, blob); await S.store.update("handovers", hid, { signed_pack: { path, name, at: nowIso(), hash: await sha256(blob) } });
  toast("Signed copy of the pack is ready");
}
async function emailSignedCopy(hid) {
  const h = await S.store.get("handovers", hid); if (!h.signed_pack || h.signed_pack.emailed_at) return;
  const c = await S.store.get("customers", h.customer_id), car = await S.store.get("cars", h.car_id); if (!c?.email || S.mode !== "github") return;
  const blob = await S.store.fileBlob(h.signed_pack.path);
  const r = await S.store.invoke("email", { kind: "pack", signed: true, to: c.email, name: c.name, order_no: h.invoice_number || "", car: carTitle(car), reg: car.reg, attachments: [{ filename: h.signed_pack.name, content: await b64(blob) }] });
  await S.store.update("handovers", hid, { signed_pack: { ...h.signed_pack, emailed_at: nowIso(), emailed_to: r.to } });
  await audit("pack_delivery", { handover_id: hid, via: "email", status: "sent", detail: `signed copy to ${r.to} (automatic)` }); toast(`Signed copy emailed to ${r.to}`);
}
// Pulls online signatures into their handovers. Safe to run any time.
async function attachEsigns() {
  const list = (await S.store.list("esign")).filter(e => e.status === "signed" && !e.attached);
  let n = 0;
  for (const e of list) {
    const h = await S.store.get("handovers", e.handover_id); if (!h) continue;
    if (!h.signatures?.customer) await S.store.update("handovers", h.id, { signatures: { ...(h.signatures || {}), customer: { name: e.signed_name, at: e.signed_at, path: e.sig_path, doc_version: e.doc_version, method: "esign", ip: e.ip, device: "online e-signature", user_agent: e.user_agent } } });
    await S.store.update("esign", e.id, { attached: true }); await audit("esign_signed", { handover_id: h.id, esign_id: e.id, ip: e.ip }); n++;
    if (h.issue_id) try { await makeSignedPack(h.id); await emailSignedCopy(h.id); } catch (err) { console.warn("signed pack", err); }
    toast(`${e.signed_name} signed ${e.order_no} online`);
  }
  return n;
}

async function packContext(h, { preview, invoiceNo, issuedAt, version } = {}) {
  const [car, customer, txs, tpls] = await Promise.all([S.store.get("cars", h.car_id), S.store.get("customers", h.customer_id), S.store.list("transactions"), S.store.list("templates")]);
  const templates = Object.fromEntries(tpls.map(t => [t.key, t]));
  const payments = txs.filter(t => t.car_id === h.car_id && [...IN_TYPES, "refund"].includes(t.type)).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const paid = payments.reduce((s, t) => s + (t.type === "refund" ? -1 : 1) * Number(t.amount), 0);
  const balance = Math.round(((Number(h.price) || 0) + (Number(h.delivery_fee) || 0) + wPrice(h) - (Number(h.px_value) || 0) - paid) * 100) / 100;
  const used = ["tcs", ...(hasW(h) ? ["warranty"] : [])];
  const draft = used.some(k => !templates[k] || templates[k].status !== "approved");
  const sigImages = {}; for (const r of ["customer", "staff"]) { const s = h.signatures?.[r]; if (s?.path) { const b = await S.store.fileBlob(s.path); if (b) sigImages[r] = await blobToDataURL(b); } }
  const no = invoiceNo || "Not issued yet";
  const v = version || h.version;
  return { biz: S.settings, car, customer: customer || {}, h, payments, paid, balance, templates, used, draft, sigImages, checklistItems: CHECKLIST, ackText: ACK, invoiceNo: no, issuedAt: issuedAt || nowIso(), ref: preview ? "PREVIEW" : `Invoice ${no}`, versionLabel: `${no} · v${v} · terms v${templates.tcs ? templates.tcs.version : "?"}` };
}
const blobToDataURL = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });

function packFlags(ctx) {
  const f = []; const b = ctx.biz;
  const drafts = ctx.used.filter(k => ctx.templates[k]?.status !== "approved");
  if (drafts.length) f.push({ block: true, text: `<b>Wording not approved:</b> ${drafts.map(k => esc(ctx.templates[k]?.title || k)).join(", ")}. Read it in the preview, check it with your adviser, then approve.`, fix: `<div class="btns">${drafts.map(k => `<button class="btn" data-approve="${k}">Approve ${esc((ctx.templates[k]?.title || k).split(" ")[0].toLowerCase())}…</button>`).join("")}</div><a class="small" href="#admin/wording">Edit wording in Admin</a>` });
  if (!b.legal_name) f.push({ block: true, text: "<b>Owner's name missing.</b> As a sole trader using a trading name, your own full name must be on the order form. Add it in Admin > Business details.", fix: `<a class="btn" href="#admin/business">Open business details</a>` });
  if (!b.invoice_address) f.push({ block: true, text: "<b>Address missing.</b> The order form must show an address where legal documents can be sent to you.", fix: `<a class="btn" href="#admin/business">Open business details</a>` });
  if (!ctx.customer.name || !ctx.customer.address) f.push({ block: true, text: "<b>Customer name and address needed.</b>", fix: `<a class="btn" href="#handover/${ctx.h.id}/customer">Add customer</a>` });
  if (!ctx.h.signatures?.customer) f.push({ block: false, text: "The customer hasn't signed the acknowledgement. You can still send, and the pack will say it wasn't signed." });
  if (ctx.balance > 0) f.push({ block: false, text: `A balance of <b>${money2(ctx.balance)}</b> is still owed. It will show on the invoice and in Money.` });
  if (ctx.balance < 0) f.push({ block: true, text: `Payments are ${money2(-ctx.balance)} more than the price. Check the price and payments.` });
  const missing = CHECKLIST.filter(it => !ctx.h.checklist?.[it.key]); if (missing.length) f.push({ block: false, text: `${missing.length} checklist item${missing.length > 1 ? "s" : ""} not ticked. They'll show as "No" in the pack.` });
  if (ctx.h.sale_type !== "on_premises") f.push({ block: false, text: "Remote sale: the buyer has a 14-day right to cancel once the car is delivered. This is covered in the terms (clause 28)." });
  if (b.vat_treatment !== "not_registered" && !b.vat_number && b.vat_treatment === "standard") f.push({ block: true, text: "VAT is set to standard rate but there's no VAT number.", fix: `<a class="btn" href="#admin/business">Fix in Admin</a>` });
  return f;
}

async function approveTemplate(key) {
  const t = (await S.store.list("templates")).find(x => x.key === key); if (!t) return;
  if (!confirm(`Approve "${t.title}" (version ${t.version})?\n\nOnly approve wording you or your adviser have checked. Your name and the time are recorded.`)) return;
  await S.store.update("templates", t.id, { status: "approved", approved_by: S.user.email, approved_at: nowIso() });
  await audit("template_approved", { key, version: t.version }); toast("Approved");
}

// Issues the pack exactly once. Retries reuse the same invoice number and the saved files.
async function issuePack(hid, via) {
  let h = await S.store.get("handovers", hid);
  if (h.status !== "draft") { location.hash = `#handover/${hid}`; return; }
  if (h.issuing) throw new Error("This pack is already being issued. Wait a moment, then open it from Today.");
  await S.store.update("handovers", hid, { issuing: true });
  try {
    const invoiceNo = h.invoice_number || await S.store.nextInvoiceNumber();
    if (!h.invoice_number) await S.store.update("handovers", hid, { invoice_number: invoiceNo });
    h = await S.store.get("handovers", hid);
    const issuedAt = nowIso();
    const ctx = await packContext(h, { invoiceNo, issuedAt });
    if (ctx.draft) throw new Error("Some wording isn't approved yet.");
    const reg = ctx.car.reg.replace(/ /g, ""); const base = `handovers/${hid}/v${h.version}`;
    const files = [];
    const all = await buildPdf(ctx, DOCS.map(d => d.key)); const allName = `${invoiceNo}-${reg}-handover-pack.pdf`;
    files.push({ name: allName, path: `${base}/${allName}`, hash: await sha256(all), kind: "combined" }); await S.store.putFile(files[0].path, all);
    for (const d of DOCS) { const b = await buildPdf(ctx, [d.key]); const n = `${invoiceNo}-${reg}-${d.key.replace("_", "-")}.pdf`; files.push({ name: n, path: `${base}/${n}`, hash: await sha256(b), kind: d.key }); await S.store.putFile(`${base}/${n}`, b); }
    const issue = await S.store.insert("issues", { kind: "invoice", number: invoiceNo, handover_id: hid, car_id: h.car_id, customer_id: h.customer_id, price: Number(h.price), version: h.version, issued_by: S.user.email, issued_at: issuedAt, files, templates: Object.fromEntries(ctx.used.map(k => [k, ctx.templates[k].version])), signatures: h.signatures, delivery_status: "prepared", recipient: ctx.customer.email || "" });
    // Record the sale
    await S.store.update("cars", h.car_id, { status: "sold", sold_price: Number(h.price), warranty_plan: wKey(h), warranty_price: wPrice(h), delivery_fee: Number(h.delivery_fee) || 0, sold_date: issuedAt.slice(0, 10), px_value: Number(h.px_value) || 0, customer_id: h.customer_id, invoice_number: invoiceNo });
    if (h.lead_id) await S.store.update("leads", h.lead_id, { stage: "sold" }).catch(() => { });
    if (S.mode === "github" && ctx.car.published) syncWebsite(h.car_id).then(() => toast("Website shows it as sold")).catch(err => toast("Website not updated: " + err.message, true));
    if (Number(h.px_value) && h.px_reg) { const px = await S.store.insert("cars", { reg: h.px_reg, make: (h.px_desc || "").split(" ").slice(1, 2).join(" "), model: (h.px_desc || "").split(" ").slice(2).join(" "), variant: h.px_desc, status: "preparing", purchase_date: issuedAt.slice(0, 10), keys: 1, known_faults: "", added_by: S.user.email, from_px_of: invoiceNo }); await S.store.insert("transactions", { car_id: px.id, type: "purchase", amount: Number(h.px_value), date: issuedAt.slice(0, 10), method: "part_exchange", note: `Part exchange against ${invoiceNo}`, by: S.user.email }); }
    await S.store.update("handovers", hid, { status: "prepared", issue_id: issue.id, issuing: false, issued_at: issuedAt });
    await audit("pack_issued", { handover_id: hid, number: invoiceNo, hash: files[0].hash });
    await deliver(hid, issue.id, via);
  } catch (e) { await S.store.update("handovers", hid, { issuing: false }); throw e; }
  location.hash = `#handover/${hid}`; render();
}

async function deliver(hid, issueId, via) {
  const issue = await S.store.get("issues", issueId);
  const log = async (status, detail) => { await S.store.insert("audit", { action: "pack_delivery", issue_id: issueId, via, status, detail: detail || "", by: S.user.email, at: nowIso() }); await S.store.update("handovers", hid, { status }); };
  // Issued records are permanent; delivery status is tracked on the handover and in the audit log.
  try {
    if (via === "email" && !(await S.store.get("handovers", hid)).signatures?.customer) {
      const to = await emailEsign(hid); await log("sent", `sent to sign: ${to}`); toast(`Sent to ${to} to sign online. The signed copy goes to them automatically when they sign.`); return;
    }
    if (via === "email") {
      const h = await S.store.get("handovers", hid), cu = await S.store.get("customers", h.customer_id), car = await S.store.get("cars", h.car_id);
      const f = issue.files.find(x => x.kind === "combined") || issue.files[0]; const blob = await S.store.fileBlob(f.path); if (!blob) throw new Error("The saved pack PDF is missing");
      const r = await S.store.invoke("email", { kind: "pack", to: cu.email, name: cu.name, order_no: issue.number, car: carTitle(car), reg: car.reg, attachments: [{ filename: f.name, content: await b64(blob) }] });
      await log("sent", `email to ${r.to}`); toast(`Pack emailed to ${r.to} from enquiries@`); return;
    }
    const blobs = []; for (const f of issue.files) { const b = await S.store.fileBlob(f.path); if (b) blobs.push(new File([b], f.name, { type: "application/pdf" })); }
    if (navigator.canShare && navigator.canShare({ files: blobs })) {
      try { await navigator.share({ files: blobs, title: `Your documents: ${issue.number}` }); await log("sent", "share sheet"); toast("Shared"); }
      catch (e) { if (e.name === "AbortError") { await log("prepared", "share cancelled"); toast("Share cancelled. The pack is saved; send it when ready."); } else throw e; }
    } else { for (const f of blobs) await saveOrShare(f, f.name); await log("sent", "downloaded"); toast("Pack saved to this device"); }
  } catch (e) { await log("failed", e.message); toast("Sending failed: " + e.message, true); }
}

async function handoverDone(h) {
  const [issues, car, cust, auditL] = await Promise.all([S.store.list("issues"), S.store.get("cars", h.car_id), S.store.get("customers", h.customer_id), S.store.list("audit")]);
  const mine = issues.filter(i => i.handover_id === h.id).sort((a, b) => a.issued_at.localeCompare(b.issued_at));
  const cur = mine.find(i => i.id === h.issue_id) || mine[mine.length - 1];
  const deliveries = auditL.filter(a => a.action === "pack_delivery" && mine.some(i => i.id === a.issue_id)).sort((a, b) => b.at.localeCompare(a.at));
  return {
    title: cur ? cur.number : "Handover", back: "#today",
    html: `<section class="panel"><div class="row between"><h1>${esc(cur?.number || "")}</h1><span class="tag ${h.status}">${{ prepared: "Prepared, not sent", sent: "Sent", failed: "Failed", corrected: "Corrected" }[h.status] || h.status}</span></div>
      <p>${esc(cust?.name || "")} · <span class="plate">${esc(car?.reg || "")}</span> ${esc(carTitle(car))}</p>
      <p class="muted">Issued ${fmtDT(cur?.issued_at)} by ${esc(nameOf(cur?.issued_by))} · price ${money2(cur?.price)}</p>
      ${h.status !== "corrected" ? `<div class="btns"><button class="btn primary" data-via="share">${h.status === "sent" ? "Share again" : "Send now"}</button>${S.mode === "github" && cust?.email ? `<button class="btn" data-via="email">Email</button>` : `<span></span>`}</div>
      <p class="muted">Sending again uses the exact same saved files. No new invoice is made.</p>` : ""}
    </section>
    ${mine.map(i => `<section class="panel"><div class="row between"><h2>${i.kind === "credit_note" ? "Credit note" : "Invoice"} ${esc(i.number)}</h2><span class="muted">v${i.version}</span></div>
      <div class="list" style="margin:0 -16px">${i.files.map((f, k) => `<button data-file="${i.id}:${k}"><div class="grow"><div class="t">${esc(f.kind === "combined" ? "Full pack (combined PDF)" : (DOCS.find(d => d.key === f.kind)?.name || f.kind))}</div><div class="s" style="word-break:break-all">SHA-256 ${f.hash.slice(0, 16)}…</div></div><span class="chev">›</span></button>`).join("")}</div></section>`).join("")}
    <section class="panel"><h2>Delivery history</h2>${deliveries.map(d => `<div class="row between small"><span>${fmtDT(d.at)} · ${esc(d.via)} · ${esc(nameOf(d.by))}</span><span class="tag ${d.status}">${esc(d.status)}</span></div>`).join("") || `<p class="muted">Not sent yet.</p>`}</section>
    ${h.status !== "corrected" ? `<button class="btn danger block" id="correct">Correct this sale (credit note)</button><p class="muted">Use this if a price, name or detail was wrong. It cancels ${esc(cur?.number || "")} with a credit note and starts a revised pack with a new invoice number.</p>` : ""}`,
    mount() {
      $$("[data-via]").forEach(b => b.onclick = async () => { b.disabled = true; await deliver(h.id, cur.id, b.dataset.via); render(); });
      $$("[data-file]").forEach(b => b.onclick = async () => { const [iid, k] = b.dataset.file.split(":"); const f = mine.find(i => i.id === iid).files[k]; const blob = await S.store.fileBlob(f.path); if (!blob) return toast("File not found", true); const ok = (await sha256(blob)) === f.hash; if (!ok) return toast("This file doesn't match the issued copy", true); await saveOrShare(new File([blob], f.name, { type: "application/pdf" }), f.name); });
      const c = $("#correct"); if (c) c.onclick = () => correctSale(h, cur);
    },
  };
}

async function correctSale(h, inv) {
  sheet(`<h2>Correct ${esc(inv.number)}</h2><p class="small">A credit note cancels the original invoice in full. The car goes back to Reserved and a revised handover (version ${h.version + 1}) opens with the same details for you to fix and send with a new invoice number. Payments already taken stay recorded.</p>
    <label class="f">What was wrong?<textarea class="i" id="why" required></textarea></label>
    <button class="btn danger block" id="go">Issue credit note</button><button class="btn" data-close>Cancel</button>`, (el, close) => {
    $("#go", el).onclick = async () => {
      const reason = $("#why", el).value.trim(); if (!reason) return toast("Say what was wrong", true);
      $("#go", el).disabled = true;
      const num = "CN-" + (await S.store.nextInvoiceNumber()).replace(/^\D+-?/, "");
      const ctx = await packContext(h, { invoiceNo: inv.number, issuedAt: nowIso() }); ctx.creditNote = { number: num, cancels: inv.number, reason }; ctx.ref = `Credit note ${num}`; ctx.draft = false;
      const blob = await buildPdf(ctx, ["invoice"]); const name = `${num}-cancels-${inv.number}.pdf`; const path = `handovers/${h.id}/v${h.version}/${name}`;
      await S.store.putFile(path, blob);
      await S.store.insert("issues", { kind: "credit_note", number: num, cancels: inv.number, reason, handover_id: h.id, car_id: h.car_id, customer_id: h.customer_id, price: -Number(inv.price), version: h.version, issued_by: S.user.email, issued_at: nowIso(), files: [{ name, path, hash: await sha256(blob), kind: "credit_note" }], delivery_status: "prepared" });
      await S.store.update("handovers", h.id, { status: "corrected" });
      await S.store.update("cars", h.car_id, { status: "reserved", sold_price: null, sold_date: null, invoice_number: null });
      const nh = await S.store.insert("handovers", { ...Object.fromEntries(Object.entries(h).filter(([k]) => !["id", "created_at", "updated_at", "status", "issue_id", "invoice_number", "issued_at", "signatures", "issuing"].includes(k))), status: "draft", version: h.version + 1, revises: h.id, signatures: {} });
      await audit("credit_note", { number: num, cancels: inv.number, reason });
      close(); toast(`Credit note ${num} issued. Fix the details and send the revised pack.`); location.hash = `#handover/${nh.id}/price`;
    };
  });
}

/* ---------------- Admin ---------------- */
async function admin(section) {
  const tpls = (await S.store.list("templates")).filter(t => TEMPLATE_DEFAULTS.some(d => d.key === t.key)).sort((a, b) => TEMPLATE_DEFAULTS.findIndex(t => t.key === a.key) - TEMPLATE_DEFAULTS.findIndex(t => t.key === b.key));
  const b = S.settings;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const perm = "Notification" in window ? Notification.permission : "unsupported";
  const open = k => section === k ? "open" : "";
  return {
    title: "Admin",
    html: `
    <section class="panel"><div class="row between"><div><h2>${esc(S.user.name)}</h2><p class="muted">${esc(S.user.email)} · ${S.live ? "Live" : "Sample mode"}</p></div><button class="btn" id="out">Sign out</button></div></section>

    <details class="panel" ${open("business")} id="business"><summary><h2 style="display:inline">Business details</h2></summary>
      <form id="biz" style="display:grid;gap:12px;margin-top:12px">
        ${[["trading_name", "Trading name"], ["legal_name", "Owner's full name (the law requires it on order forms and invoices)"], ["invoice_address", "Address for legal documents (required on order forms)", "textarea"], ["phone", "Phone"], ["whatsapp", "WhatsApp number (with 44)"], ["email", "Email"], ["viewing_location", "Viewing location"], ["website", "Website (when confirmed)"], ["company_number", "Company number (if limited)"], ["vat_number", "VAT number (if registered)"]].map(([k, l, t]) => `<label class="f">${l}${t === "textarea" ? `<textarea class="i" name="${k}" style="min-height:72px">${esc(b[k])}</textarea>` : `<input class="i" name="${k}" value="${esc(b[k])}">`}</label>`).join("")}
        <label class="f">VAT<select class="i" name="vat_treatment"><option value="not_registered" ${b.vat_treatment === "not_registered" ? "selected" : ""}>Not VAT registered</option><option value="margin_scheme" ${b.vat_treatment === "margin_scheme" ? "selected" : ""}>Registered, second-hand margin scheme</option><option value="standard" ${b.vat_treatment === "standard" ? "selected" : ""}>Registered, standard VAT</option></select><span class="hint">Ask your accountant which applies.</span></label>
        <div class="btns"><label class="f">Invoice prefix<input class="i" name="invoice_prefix" value="${esc(b.invoice_prefix)}"></label><label class="f">Goodwill look-over (days)<input class="i" name="aftercare_days" type="number" value="${esc(b.aftercare_days)}"></label></div>
        ${S.live ? "" : `<label class="f">Next invoice number<input class="i" name="next_invoice_number" type="number" value="${esc(b.next_invoice_number)}"></label>`}
        <button class="btn primary block">Save business details</button></form></details>

    ${(() => { const p = pricingSettings(b); const n = (k, l, h = "") => `<label class="f">${l}${h ? ` <span class="hint">${h}</span>` : ""}<input class="i" name="${k}" type="number" inputmode="numeric" value="${esc(p[k])}"></label>`; return `<details class="panel" ${open("pricing")} id="pricing"><summary><h2 style="display:inline">Pricing rules</h2></summary>
      <form id="prf" style="display:grid;gap:12px;margin-top:12px">
        <p class="muted" style="margin:0">Used for every car's recommended price, floor and price drops. Prices are fixed: no haggling, and the admin fee is already in the price.</p>
        <div class="btns">${n("target_margin", "Target profit per car (£)")}${n("min_margin", "Minimum profit (£)", "the floor: never below cost + this")}</div>
        <div class="btns">${n("launch_pctl", "Launch position (%)", "0 cheapest, 50 middle, 100 dearest")}${n("trade_out_day", "Trade out after (days on sale)")}</div>
        <div class="btns"><label class="f">Price endings<select class="i" name="ending">${[["45/95", "£1,745 or £1,795"], ["95", "£1,795 only"], ["none", "Round tens"]].map(([v, l]) => `<option value="${v}" ${p.ending === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>${n("band", "Search band (£)", "sites filter in steps of")}</div>
        <label class="row"><input type="checkbox" name="snap_bands" ${p.snap_bands ? "checked" : ""}> Drop just under a search band (£2,045 becomes £1,995)</label>
        <label class="f">Price drops <span class="hint">day:percent off the launch price, and "floor" for the quick-sale price. e.g. 14:3, 28:6, 42:10, 60:floor</span><input class="i" name="ladder" value="${esc(ladderToText(p.ladder))}"></label>
        <label class="row"><input type="checkbox" name="auto" ${p.auto ? "checked" : ""}> Apply price drops automatically and update the website</label>
        <div class="btns">${n("mot_months", "Fresh MOT if under (months)", "MOT ends sooner than this: MOT it before sale")}${n("mot_cost", "Cost of an MOT (£)")}</div>
        <div class="btns three">${n("year_pct", "% per year")}${n("mile_pct_per_10k", "% per 10k miles")}${n("private_uplift_pct", "Private ad uplift %")}</div>
        <label class="f">The price includes <span class="hint">one per line. Added to every write-up</span><textarea class="i" name="price_includes">${esc(p.price_includes)}</textarea></label>
        <button class="btn primary block">Save pricing rules</button></form></details>`; })()}

    <details class="panel" ${open("wording")} id="wording"><summary><h2 style="display:inline">Wording for the handover pack</h2></summary>
      <p class="muted" style="margin-top:12px">Nothing here has been checked by a lawyer. Each piece starts as a draft and packs can't be sent until the wording they use is approved. Editing approved wording makes a new draft version.</p>
      <div class="list" style="margin:0 -16px">${tpls.map(t => `<button data-tpl="${t.id}"><div class="grow"><div class="t">${esc(t.title)}</div><div class="s">Version ${t.version}${t.approved_at ? ` · approved by ${esc(nameOf(t.approved_by))} ${fmtDate(t.approved_at)}` : ""}</div></div><span class="tag ${t.status === "approved" ? "sent" : "draft"}">${t.status === "approved" ? "Approved" : "Draft"}</span></button>`).join("")}</div></details>

    <details class="panel" ${open("team")}><summary><h2 style="display:inline">Team</h2></summary>
      ${S.mode === "github" ? `<div style="margin-top:12px;display:grid;gap:12px">
        <div class="list" style="margin:0 -16px">${S.team.map((t, i) => `<div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--line)"><div class="grow"><div class="t">${esc(t.name)}</div><div class="s">GitHub: ${esc(t.email)}${t.email.toLowerCase() === CONFIG.GITHUB.owner.toLowerCase() ? " · owner" : t.invited ? ` · invited ${fmtDate(t.invited)}` : ""}</div></div>${t.email.toLowerCase() === CONFIG.GITHUB.owner.toLowerCase() || t.email.toLowerCase() === S.user.email.toLowerCase() ? "" : `<button class="btn danger" data-rm="${i}" style="min-height:40px">Remove</button>`}</div>`).join("")}</div>
        ${S.user.email.toLowerCase() === CONFIG.GITHUB.owner.toLowerCase() ? `<form id="addstaff" style="display:grid;gap:12px"><h3 style="margin:8px 0 0">Add a staff member</h3>
          <p class="muted" style="margin:0">They need a free GitHub account first (github.com/signup). Then put their name and GitHub username here. They'll get an email invitation from GitHub to accept, and after that they sign in at motorwisehereford.co.uk/desk.</p>
          <div class="btns"><label class="f">Name<input class="i" name="name" required placeholder="Tom"></label><label class="f">GitHub username<input class="i" name="login" required autocapitalize="off" autocomplete="off" placeholder="e.g. tom-smith"></label></div>
          <button class="btn primary block">Invite</button></form>` : `<p class="muted">Only the owner can add or remove staff.</p>`}
        <p class="muted" style="margin:0">Staff can see and edit everything in the Desk, including the accounts, and publish cars to the website.</p></div>`
      : S.live ? `<div style="margin-top:12px">${S.team.map(t => `<p>${esc(t.name)} · <span class="muted">${esc(t.email)}</span></p>`).join("")}<p class="muted">Add or remove people in Supabase (see SETUP.md, step 3).</p></div>`
        : `<form id="team" style="display:grid;gap:12px;margin-top:12px">${S.team.map((t, i) => `<div class="btns"><label class="f">Name<input class="i" name="n${i}" value="${esc(t.name)}"></label><label class="f">Email<input class="i" name="e${i}" value="${esc(t.email)}"></label></div>`).join("")}<button class="btn block">Save names</button></form>`}</details>

    <details class="panel" ${open("notify")} ${section === "notify" ? "open" : ""}><summary><h2 style="display:inline">Notifications</h2></summary>
      <div style="display:grid;gap:12px;margin-top:12px">
      ${iOS && !standalone ? `<div class="flag red">On iPhone, notifications only work once Motorwise Desk is added to your Home Screen and opened from there. See "Install on iPhone" below.</div>` : ""}
      <p>Status on this phone: <b>${{ granted: "On", denied: "Blocked in Settings", default: "Not turned on yet", unsupported: "Not supported here" }[perm]}</b></p>
      <p class="muted">What you'll get: both of you for new enquiries nobody has picked up; only the assigned person for their follow-ups and viewings. Lock-screen alerts never show customer names or numbers.</p>
      ${!S.live || !CONFIG.VAPID_PUBLIC_KEY ? `<p class="muted">Background alerts (when the app is closed) need the live setup. In sample mode you can test that this phone shows alerts.</p>` : ""}
      <div class="btns"><button class="btn primary" id="nperm" ${perm === "granted" || perm === "unsupported" ? "disabled" : ""}>Turn on</button><button class="btn" id="ntest" ${perm !== "granted" ? "disabled" : ""}>Send test</button></div></div></details>

    <details class="panel" ${open("install")}><summary><h2 style="display:inline">Install on iPhone</h2></summary>
      <ol style="margin:12px 0 0;padding-left:20px;display:grid;gap:6px">
        <li>Open the Motorwise Desk link in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (square with an arrow).</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open it from the new icon and sign in.</li><li>Go to Admin > Notifications, tap <b>Turn on</b>, then <b>Allow</b>, then <b>Send test</b>.</li></ol>
      <p class="muted">${standalone ? "You're using the installed app." : "You're in the browser, not the installed app."}</p></details>

    <details class="panel" ${open("data")}><summary><h2 style="display:inline">Reports, exports and backups</h2></summary>
      <div style="display:grid;gap:8px;margin-top:12px">
      <button class="btn" id="exp">Accountant exports (CSV)</button>
      <button class="btn" id="bak">Download full backup (records)</button>
      ${S.live ? `<p class="muted">Photos, receipts and issued PDFs are stored in Supabase. Supabase also keeps daily database backups on paid plans; on the free plan, download a backup here weekly.</p>` : `<label class="btn">Restore a backup<input type="file" accept="application/json" id="restore" hidden></label><button class="btn danger" id="reset">Reset sample data</button>`}
      </div></details>

    <details class="panel" ${open("services")}><summary><h2 style="display:inline">Connected services</h2></summary>
      <div style="display:grid;gap:8px;margin-top:12px">
      ${[["Shared data and sign-in (Supabase)", S.live], ["Notifications when the app is closed", S.live && !!CONFIG.VAPID_PUBLIC_KEY], ["Emails from enquiries@ (Resend)", S.mode === "github"], ["Vehicle lookup (DVLA)", S.live && !!b.lookup_enabled], ["Automatic WhatsApp import", false], ["Automatic market check (eBay)", S.mode === "github" && (() => { try { return !localStorage.getItem("mw-market-off") && !!localStorage.getItem("mw-market-ok"); } catch { return false; } })()], ["Photo agent (studio photos)", false]].map(([l, on]) => `<div class="row between"><span>${l}</span><span class="tag ${on ? "sent" : ""}">${on ? "On" : "Not set up"}</span></div>`).join("")}
      ${S.mode === "github" ? `<button class="btn" id="motall" type="button">Check every car's MOT now</button><p class="muted" id="motmsg" style="margin:0">Fills MOT dates, advisories and safety recalls from DVLA and DVSA. It also runs by itself once a week for each car.</p><button class="btn primary" id="testsign" type="button">Send me a sample signing email (to enquiries@)</button><button class="btn" id="testmail" type="button">Send a test email to enquiries@</button><label class="row"><input type="checkbox" id="lk" ${b.lookup_enabled ? "checked" : ""}> Vehicle lookup is set up</label>` : ""}
      <p class="muted">WhatsApp messages are logged by pasting them into a lead. Automatic import needs the WhatsApp Business Platform (a separate number and a Meta business account).</p></div></details>
    <p class="muted" style="text-align:center">Motorwise Desk · ${S.live ? "Live" : "Sample mode"}</p>`,
    mount() {
      const as = $("#addstaff"); if (as) as.onsubmit = async e => {
        e.preventDefault(); const d = formData(e.target); const login = String(d.login || "").trim().replace(/^@/, "");
        if (!/^[A-Za-z0-9-]{1,39}$/.test(login)) return toast("That isn't a valid GitHub username", true);
        if (S.team.some(t => t.email.toLowerCase() === login.toLowerCase())) return toast("They're already on the team", true);
        const b = e.target.querySelector("button"); b.disabled = true; b.textContent = "Inviting…";
        try {
          await S.store.inviteStaff(login);
          const team = [...S.team, { name: d.name.trim(), email: login, invited: new Date().toISOString() }];
          await S.store.update("settings", S.settings.id, { team }); await S.store.flush();
          await audit("staff_invited", { login }); toast(`Invited ${d.name}. Ask them to accept the GitHub email, then sign in at /desk.`); render();
        } catch (err) { toast(err.message, true); b.disabled = false; b.textContent = "Invite"; }
      };
      $$("[data-rm]").forEach(btn => btn.onclick = async () => {
        const t = S.team[Number(btn.dataset.rm)]; if (!confirm(`Remove ${t.name}? They'll lose access to the Desk and the website admin straight away.`)) return;
        try { await S.store.removeStaff(t.email); await S.store.update("settings", S.settings.id, { team: S.team.filter(x => x !== t) }); await S.store.flush(); await audit("staff_removed", { login: t.email }); toast(`${t.name} removed`); render(); }
        catch (err) { toast(err.message, true); }
      });
      $("#out").onclick = async () => { await S.store.signOut(); S.user = null; location.hash = ""; render(); };
      $("#biz").onsubmit = async e => { e.preventDefault(); await S.store.update("settings", b.id, formData(e.target)); toast("Saved"); render(); };
      const ma = $("#motall"); if (ma) ma.onclick = async () => { ma.disabled = true; try { const r = await refreshMot({ force: true, progress: m => $("#motmsg").textContent = m }); $("#motmsg").textContent = `Done: ${r.checked} car${r.checked === 1 ? "" : "s"} checked, ${r.changed} new MOT date${r.changed === 1 ? "" : "s"}, ${r.recalls} recall${r.recalls === 1 ? "" : "s"}.`; } catch (err) { $("#motmsg").textContent = err.message; } ma.disabled = false; };
      $("#prf").onsubmit = async e => { e.preventDefault(); const d = formData(e.target); const lad = ladderFromText(d.ladder); if (!lad.length) return toast("Price drops need at least one step, like 14:3", true);
        const pricing = { ...d, ladder: lad }; for (const k of ["target_margin", "min_margin", "launch_pctl", "trade_out_day", "band", "year_pct", "mile_pct_per_10k", "private_uplift_pct", "mot_months", "mot_cost"]) pricing[k] = Number(d[k]) || 0;
        pricing.launch_pctl = Math.max(0, Math.min(100, pricing.launch_pctl));
        await S.store.update("settings", b.id, { pricing }); await audit("pricing_rules", pricing); toast("Pricing rules saved"); render(); };
      const tf = $("#team"); if (tf) tf.onsubmit = async e => { e.preventDefault(); const d = formData(e.target); const team = S.team.map((t, i) => ({ name: d["n" + i] || t.name, email: (d["e" + i] || t.email).toLowerCase() })); await S.store.update("settings", b.id, { team }); toast("Saved"); render(); };
      $$("[data-tpl]").forEach(x => x.onclick = () => templateSheet(tpls.find(t => t.id === x.dataset.tpl)));
      $("#nperm").onclick = async () => { const p = await Notification.requestPermission(); if (p === "granted") { await subscribePush(); toast("Notifications on"); } else toast("Notifications were not allowed. Change it in iPhone Settings > Notifications > MW Desk.", true); render(); };
      $("#ntest").onclick = async () => {
        if (S.live && CONFIG.VAPID_PUBLIC_KEY) { try { await S.store.invoke("notify", { type: "test", email: S.user.email }); toast("Test sent. It should arrive in a few seconds."); } catch (e) { toast("Test failed: " + e.message, true); } return; }
        const reg = await navigator.serviceWorker?.getRegistration(); if (reg) reg.showNotification("Test notification", { body: "Notifications are working.", icon: "icons/icon-192.png", badge: "icons/icon-192.png" }); else new Notification("Test notification", { body: "Notifications are working." });
        toast("Test shown on this phone");
      };
      $("#exp").onclick = exportSheet;
      $("#bak").onclick = async () => { const out = { app: "motorwise-desk", exported_at: nowIso(), mode: S.live ? "live" : "sample" }; for (const t of ["cars", "photos", "leads", "viewings", "transactions", "customers", "handovers", "issues", "templates", "settings", "audit"]) out[t] = await S.store.list(t); await downloadText(JSON.stringify(out, null, 1), `motorwise-desk-backup-${todayISO()}.json`, "application/json"); };
      const rs = $("#restore"); if (rs) rs.onchange = async e => { const data = JSON.parse(await e.target.files[0].text()); if (data.app !== "motorwise-desk") return toast("That isn't a Motorwise Desk backup", true); if (!confirm("Replace the sample data on this phone with this backup?")) return; await S.store.wipe(); for (const [t, rows] of Object.entries(data)) if (Array.isArray(rows)) for (const r of rows) await S.store.insert(t, r); toast("Restored"); render(); };
      const rz = $("#reset"); if (rz) rz.onclick = async () => { if (!confirm("Delete all sample data on this phone and start again?")) return; await S.store.wipe(); await seedSample(S.store); toast("Sample data reset"); render(); };
      const ts = $("#testsign"); if (ts) ts.onclick = async () => { ts.disabled = true; try { await S.store.invoke("email", { kind: "test", sample: "esign", attachments: [{ filename: "SAMPLE-to-sign.pdf", content: await b64(await (await fetch("/sign/sample.pdf")).blob()) }] }); toast("Sample signing email sent to enquiries@"); } catch (e) { toast(e.message, true); } ts.disabled = false; };
      const tm = $("#testmail"); if (tm) tm.onclick = async () => { tm.disabled = true; try { await S.store.invoke("email", { kind: "test" }); toast("Test sent. Check the enquiries@ inbox."); } catch (e) { toast(e.message, true); } tm.disabled = false; };
      const lk = $("#lk"); if (lk) lk.onchange = async () => { await S.store.update("settings", b.id, { lookup_enabled: lk.checked }); render(); };
    },
  };
}

function templateSheet(t) {
  sheet(`<h2>${esc(t.title)}</h2><p class="muted">Version ${t.version} · ${t.status === "approved" ? `approved by ${esc(nameOf(t.approved_by))} ${fmtDate(t.approved_at)}` : "draft"}. Placeholders like {phone} are filled from Business details.</p>
    <textarea class="i" id="body" style="min-height:280px">${esc(t.body)}</textarea>
    <button class="btn" id="save">Save as new draft</button>
    ${t.status !== "approved" ? `<button class="btn primary" id="appr">Approve this version</button>` : ""}
    <button class="btn" data-close>Close</button>`, (el, close) => {
    $("#save", el).onclick = async () => { const body = $("#body", el).value; if (body === t.body) return close(); await S.store.update("templates", t.id, { body, version: (t.version || 1) + 1, status: "draft", approved_by: null, approved_at: null }); await audit("template_edited", { key: t.key, version: (t.version || 1) + 1 }); close(); toast("Saved as a new draft"); render(); };
    const a = $("#appr", el); if (a) a.onclick = async () => { close(); await approveTemplate(t.key); render(); };
  });
}

async function subscribePush() {
  if (!S.live || !CONFIG.VAPID_PUBLIC_KEY || !("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(CONFIG.VAPID_PUBLIC_KEY.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - CONFIG.VAPID_PUBLIC_KEY.length % 4) % 4)), c => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await S.store.savePush(sub, S.user);
}

boot();

// ---------- Marketing ----------
const siteCarUrl = c => `${CONFIG.GITHUB.siteUrl}/#car-${[c.make, c.model, c.variant, c.stock_id].filter(Boolean).join(" ").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
function marketplaceText(c) {
  const bits = [c.year, c.make, c.model, c.variant].filter(Boolean).join(" ");
  const spec = [c.mileage ? `${Number(c.mileage).toLocaleString("en-GB")} miles` : "", c.fuel, c.gearbox, c.engine, c.colour, c.mot_expiry ? `MOT until ${fmtDate(c.mot_expiry)}` : ""].filter(Boolean).join(" · ");
  return { title: bits, price: c.asking_price ? String(c.asking_price) : "",
    body: `${c.description || ""}\n\n${spec}\n\nNo admin fees: the price is the price. Free 3-month warranty on cars over £1,500.\nViewings by appointment at Mortimer Road Trading Centre, Hereford HR4 9SP.\nMessage us here or WhatsApp ${S.settings.phone || "07424 947219"}.\nMore photos: ${siteCarUrl(c)}` };
}
async function marketplaceSheet(c, photos) {
  const t = marketplaceText(c);
  sheet(`<h2>Post on Facebook Marketplace</h2>
    <p class="small">Facebook doesn't let any app post to Marketplace for you, so this does the typing. Open Marketplace, tap <b>Create new listing &gt; Vehicle</b>, and paste each part.</p>
    <ol class="small" style="padding-left:18px"><li>Tap <b>Save photos</b> and add them to the listing.</li><li>Fill in year, make, model, mileage and price from below.</li><li>Tap <b>Copy description</b> and paste it in.</li></ol>
    <label class="f">Title<input class="i" readonly value="${esc(t.title)}"></label>
    <label class="f">Price (£)<input class="i" readonly value="${esc(t.price)}"></label>
    <label class="f">Description<textarea class="i" id="mk-body" style="min-height:220px">${esc(t.body)}</textarea></label>
    <div class="btns"><button class="btn primary" id="mk-copy">Copy description</button><button class="btn" id="mk-photos">Save photos (${photos.length})</button></div>
    <a class="btn block" href="https://www.facebook.com/marketplace/create/vehicle" target="_blank" rel="noopener">Open Marketplace</a>
    <button class="btn" data-close>Done</button>`, (el) => {
    $("#mk-copy", el).onclick = async () => { try { await navigator.clipboard.writeText($("#mk-body", el).value); toast("Description copied"); } catch { $("#mk-body", el).select(); toast("Select all and copy", true); } };
    $("#mk-photos", el).onclick = async () => {
      const files = []; for (const [i, ph] of photos.entries()) { const b = await S.store.fileBlob(ph.path); if (b) files.push(new File([b], `${c.stock_id || c.reg}-${i + 1}.jpg`, { type: b.type || "image/jpeg" })); }
      if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files }); } catch { } } else { for (const f of files) await saveOrShare(f, f.name); }
    };
  });
}
async function marketingScreen(tab = "waiting") {
  const [posts, carsL] = await Promise.all([S.store.list("posts"), S.store.list("cars")]);
  const carById = Object.fromEntries(carsL.map(c => [c.id, c]));
  const kindL = { new: "New car", price: "Price drop", reserved: "Reserved", sold: "Sold", weekly: "Weekly round-up", bump: "Still available", brand: "Brand post", engagement: "Your shout", roundup: "Stock round-up", going_out: "Off to its new home", sold_roundup: "Recently sold", showcase: "Showcase" };
  const when = p => p.post_after ? new Date(p.post_after).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "") : "";
  const later = p => p.post_after && new Date(p.post_after) > new Date();
  const localDT = iso => { const x = new Date(iso); return new Date(x.getTime() - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
  const groups = { waiting: posts.filter(p => p.status === "draft"), queued: posts.filter(p => p.status === "approved"), posted: posts.filter(p => p.status === "posted"), other: posts.filter(p => ["skipped", "failed"].includes(p.status)) };
  const list = (groups[tab] || []).sort((a, b) => ["waiting", "queued"].includes(tab) ? (a.post_after || "").localeCompare(b.post_after || "") : (b.posted_at || b.created_at || "").localeCompare(a.posted_at || a.created_at || ""));
  const card = p => { const c = carById[p.car_id]; return `<section class="panel post" data-id="${p.id}">
    <div class="row between"><b>${kindL[p.kind] || p.kind}${c ? ` · ${esc(c.stock_id || c.reg)} ${esc(carTitle(c))}` : ""}</b><span class="muted small">${p.status === "posted" ? fmtDT(p.posted_at || p.created_at) : p.post_after ? `Goes out ${esc(when(p))}` : "Goes out as soon as approved"}</span></div>
    ${(p.images || []).length ? `<div class="pimgs">${p.images.slice(0, 4).map(u => `<img src="${esc(u)}" alt="" loading="lazy">`).join("")}${p.images.length > 4 ? `<span>+${p.images.length - 4}</span>` : ""}</div>` : ""}
    ${p.status === "draft" ? `<textarea class="i ptext" style="min-height:150px">${esc(p.text || "")}</textarea>
      ${p.post_after ? `<label class="muted small" style="display:block;margin-top:8px">Goes out <input class="i pwhen" type="datetime-local" value="${localDT(p.post_after)}" style="width:auto;display:inline-block;margin-left:6px"></label>` : ""}
      <div class="btns"><button class="btn primary" data-ok>Approve</button><button class="btn" data-skip>Skip</button></div>`
      : `<p style="white-space:pre-wrap;margin:8px 0">${esc(p.text || "")}</p>${p.status === "posted" && p.fb_url ? `<a class="small" href="${esc(p.fb_url)}" target="_blank" rel="noopener">View on Facebook</a>` : ""}${p.status === "approved" ? `<p class="muted">Approved. ${later(p) ? `Goes out ${esc(when(p))}.` : "It posts within the hour."}</p><div class="btns"><button class="btn" data-undo>Undo</button></div>` : ""}${p.status === "failed" ? `<div class="flag red">Didn't post: ${esc(p.error || "unknown error")}</div><div class="btns"><button class="btn" data-retry>Try again</button></div>` : ""}`}
  </section>`; };
  return {
    title: "Marketing",
    html: `<div class="chips" role="group">${[["waiting", `Waiting for you (${groups.waiting.length})`], ["queued", `Approved (${groups.queued.length})`], ["posted", `Posted (${groups.posted.length})`], ["other", "Skipped"]].map(([k, l]) => `<button aria-pressed="${k === tab}" data-tab="${k}">${l}</button>`).join("")}</div>
      ${tab === "waiting" && list.length > 1 ? `<div class="btns" style="margin:0 0 12px"><button class="btn primary" id="okall">Approve all ${list.length}</button><span class="muted small" style="align-self:center">Each one still goes out on its own date.</span></div>` : ""}
      ${list.map(card).join("") || `<div class="empty">${tab === "waiting" ? "Nothing waiting. New cars, price drops, reserved and sold cars get a post written for you here automatically." : "Nothing here yet."}</div>`}
      <p class="muted">Posts go to the Motorwise Facebook Page. For Marketplace, open a car and tap <b>Post on Facebook Marketplace</b>.</p>`,
    mount() {
      $$("[data-tab]").forEach(b => b.onclick = () => location.hash = `#marketing/${b.dataset.tab}`);
      const all = $("#okall"); if (all) all.onclick = async () => { all.disabled = true; for (const el of $$(".post")) { const w = $(".pwhen", el); const patch = { text: $(".ptext", el).value, status: "approved", approved_by: S.user.email, approved_at: nowIso() }; if (w && w.value) patch.post_after = new Date(w.value).toISOString(); await S.store.update("posts", el.dataset.id, patch); await audit("post_approved", { post_id: el.dataset.id }); } toast("All approved. Each goes out on its date."); render(); };
      $$(".post").forEach(el => { const id = el.dataset.id;
        const ok = $("[data-ok]", el); if (ok) ok.onclick = async () => { const w = $(".pwhen", el); const patch = { text: $(".ptext", el).value, status: "approved", approved_by: S.user.email, approved_at: nowIso() }; if (w && w.value) patch.post_after = new Date(w.value).toISOString(); await S.store.update("posts", id, patch); await audit("post_approved", { post_id: id }); toast(patch.post_after && new Date(patch.post_after) > new Date() ? "Approved. It goes out on its date." : "Approved. It posts within the hour."); render(); };
        const sk = $("[data-skip]", el); if (sk) sk.onclick = async () => { await S.store.update("posts", id, { status: "skipped" }); render(); };
        const un = $("[data-undo]", el); if (un) un.onclick = async () => { await S.store.update("posts", id, { status: "draft" }); render(); };
        const rt = $("[data-retry]", el); if (rt) rt.onclick = async () => { await S.store.update("posts", id, { status: "approved", error: "" }); render(); };
      });
    },
  };
}

// ---------- Diary ----------
const EV = { handover: ["Handover", "#087C70"], collection: ["Collection", "#087C70"], delivery: ["Delivery", "#2563EB"], viewing: ["Viewing", "#7C3AED"], prep: ["Prep / MOT / valet", "#E8A317"], mot: ["MOT due", "#C62828"], sor: ["SOR ends", "#C62828"], other: ["Other", "#5B6675"] };
const isoDay = d => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
async function diaryItems() {
  const [evs, hos, vws, carsL, custs] = await Promise.all(["events", "handovers", "viewings", "cars", "customers"].map(t => S.store.list(t)));
  const car = id => carsL.find(c => c.id === id), cust = id => custs.find(c => c.id === id);
  const carTxt = c => c ? `${c.reg || ""} ${carTitle(c)}`.trim() : "";
  const out = [];
  for (const e of evs) out.push({ id: e.id, own: true, day: e.date, time: e.time || "", type: e.type || "other", title: e.title || EV[e.type]?.[0] || "Event", sub: [carTxt(car(e.car_id)), e.who, e.note].filter(Boolean).join(" · "), done: !!e.done });
  for (const h of hos) if (h.delivery_date && h.status !== "corrected") { const c = car(h.car_id); out.push({ href: `#handover/${h.id}`, day: h.delivery_date, time: "", type: Number(h.delivery_fee) ? "delivery" : "handover", title: `${Number(h.delivery_fee) ? "Delivery" : "Handover"}: ${cust(h.customer_id)?.name || "customer"}`, sub: carTxt(c) + (h.delivery_address ? ` · ${h.delivery_address}` : "") }); }
  for (const v of vws) if (v.at) out.push({ href: `#viewing/${v.id}`, day: isoDay(v.at), time: fmtTime(v.at), type: "viewing", title: "Viewing", sub: carTxt(car(v.car_id)) });
  for (const c of carsL.filter(c => !c.sample && !["sold", "returned"].includes(c.status))) {
    if (c.mot_expiry) out.push({ href: `#car/${c.id}`, day: c.mot_expiry, time: "", type: "mot", title: "MOT runs out", sub: carTxt(c) });
    if (c.sor && c.sor_until) out.push({ href: `#car/${c.id}`, day: c.sor_until, time: "", type: "sor", title: "Sale-or-return period ends", sub: carTxt(c) });
  }
  return out.sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
}
function eventSheet(e = {}, carsL = []) {
  sheet(`<h2>${e.id ? "Edit" : "Add to diary"}</h2>
    <form id="evf" class="grid">
      <label class="f">What<select class="i" name="type">${Object.entries(EV).filter(([k]) => !["mot", "sor"].includes(k)).map(([k, [l]]) => `<option value="${k}" ${e.type === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <div class="btns"><label class="f">Day<input class="i" type="date" name="date" required value="${esc(e.date || todayISO())}"></label><label class="f">Time <span class="hint">optional</span><input class="i" type="time" name="time" value="${esc(e.time || "")}"></label></div>
      <label class="f">Car <span class="hint">optional</span><select class="i" name="car_id"><option value="">None</option>${carsL.filter(c => !c.sample && c.status !== "returned").map(c => `<option value="${c.id}" ${e.car_id === c.id ? "selected" : ""}>${esc(c.stock_id || "")} ${esc(c.reg || "")} ${esc(carTitle(c))}${c.status === "sold" ? " (sold)" : ""}</option>`).join("")}</select></label>
      <label class="f">Who <span class="hint">optional</span><input class="i" name="who" value="${esc(e.who || "")}" placeholder="e.g. Madison, or Tom"></label>
      <label class="f">Note <span class="hint">optional</span><input class="i" name="note" value="${esc(e.note || "")}"></label>
      <button class="btn primary block">Save</button>
      ${e.id ? `<div class="btns"><button type="button" class="btn" id="evdone">${e.done ? "Mark not done" : "Mark done"}</button><button type="button" class="btn danger" id="evdel">Delete</button></div>` : ""}
    </form>`, (el, close) => {
    $("#evf", el).onsubmit = async ev => { ev.preventDefault(); const d = formData(ev.target); const c = carsL.find(x => x.id === d.car_id); d.title = `${EV[d.type][0]}${d.who ? ": " + d.who : ""}`; if (e.id) await S.store.update("events", e.id, d); else await S.store.insert("events", { ...d, by: S.user.email }); close(); toast("Saved in the diary"); render(); };
    const dn = $("#evdone", el); if (dn) dn.onclick = async () => { await S.store.update("events", e.id, { done: !e.done }); close(); render(); };
    const dl = $("#evdel", el); if (dl) dl.onclick = async () => { if (!confirm("Delete this from the diary?")) return; await S.store.remove("events", e.id); close(); render(); };
  });
}
async function diaryScreen(arg) {
  const [items, carsL, evs] = await Promise.all([diaryItems(), S.store.list("cars"), S.store.list("events")]);
  const tdy = todayISO();
  const base = /^\d{4}-\d{2}$/.test(arg || "") ? new Date(arg + "-01T12:00") : new Date();
  const y = base.getFullYear(), m = base.getMonth();
  const ym = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const first = new Date(y, m, 1), start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));
  const byDay = {}; for (const it of items) (byDay[it.day] ||= []).push(it);
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const dayLabel = d => d === tdy ? "Today" : d === isoDay(Date.now() + 864e5) ? "Tomorrow" : fmtDay(d + "T12:00");
  const row = it => `<button class="ditem ${it.done ? "done" : ""}" ${it.own ? `data-ev="${it.id}"` : `data-href="${it.href}"`}><i style="background:${EV[it.type]?.[1] || "#5B6675"}"></i><span class="tm">${esc(it.time || "")}</span><span class="grow"><b>${esc(it.title)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span></button>`;
  const upcoming = items.filter(it => it.day >= tdy && it.day <= isoDay(Date.now() + 13 * 864e5) && !(it.type === "mot" && it.day > isoDay(Date.now() + 30 * 864e5)));
  const groups = {}; for (const it of upcoming) (groups[it.day] ||= []).push(it);
  return {
    title: "Diary",
    html: `<div class="row between"><div class="chips"><button data-m="${ym(new Date(y, m - 1, 1))}" aria-label="Previous month">‹</button><button aria-pressed="true">${first.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</button><button data-m="${ym(new Date(y, m + 1, 1))}" aria-label="Next month">›</button></div><button class="btn primary" id="evadd">+ Add</button></div>
    <div class="diary">
      <section class="panel cal"><div class="cgrid">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<b>${d}</b>`).join("")}${cells.map(d => { const k = isoDay(d); const its = byDay[k] || []; return `<button class="cday ${d.getMonth() !== m ? "out" : ""} ${k === tdy ? "today" : ""}" data-day="${k}"><span>${d.getDate()}</span><em>${its.slice(0, 4).map(it => `<i style="background:${EV[it.type]?.[1]}"></i>`).join("")}</em></button>`; }).join("")}</div>
        <div class="legend">${Object.entries(EV).filter(([k]) => k !== "collection").map(([, [l, c]]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}</div></section>
      <section class="panel"><h2 id="dhead">Next 2 weeks</h2><div id="dlist">${Object.keys(groups).map(d => `<h3 class="dday">${dayLabel(d)}</h3>${groups[d].map(row).join("")}`).join("") || `<p class="muted">Nothing booked. Tap <b>+ Add</b> for a handover, collection, viewing or prep job.</p>`}</div></section>
    </div>`,
    mount() {
      $$("[data-m]").forEach(b => b.onclick = () => location.hash = `#diary/${b.dataset.m}`);
      $("#evadd").onclick = () => eventSheet({}, carsL);
      const wire = () => { $$("[data-ev]").forEach(b => b.onclick = () => eventSheet(evs.find(e => e.id === b.dataset.ev), carsL)); $$("[data-href]").forEach(b => b.onclick = () => location.hash = b.dataset.href); };
      wire();
      $$("[data-day]").forEach(b => b.onclick = () => { const k = b.dataset.day; $$(".cday").forEach(x => x.removeAttribute("aria-current")); b.setAttribute("aria-current", "true"); $("#dhead").innerHTML = `${dayLabel(k)} <button class="btn" id="evaddday" style="float:right;min-height:34px">+ Add</button>`; $("#dlist").innerHTML = (byDay[k] || []).map(row).join("") || `<p class="muted">Nothing on this day.</p>`; $("#evaddday").onclick = () => eventSheet({ date: k }, carsL); wire(); });
    },
  };
}

// ---------- Planner: how much can we spend on stock, and when ----------
async function plannerScreen() {
  const [carsL, txs, hos, evs] = await Promise.all(["cars", "transactions", "handovers", "events"].map(t => S.store.list(t)));
  const P = { cash: 0, cash_date: "", reserve: 1000, people: 2, drawings_each: 3000, overheads: 0, margin: 1000, ...(S.settings.planner || {}) };
  const real = carsL.filter(c => !c.sample && c.status !== "returned");
  const DAY = 864e5, today = new Date(todayISO() + "T12:00");
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  // Cash: what they typed, moved on by any car money recorded since that date
  const since = P.cash_date || "0000";
  const flowIn = t => IN_TYPES.includes(t.type) ? Number(t.amount) || 0 : 0;
  const flowOut = t => ["purchase", "expense", "overhead", "refund", "sor_payout"].includes(t.type) ? Number(t.amount) || 0 : 0;
  const after = txs.filter(t => (t.date || "") > since);
  const cashNow = Number(P.cash) + after.reduce((a, t) => a + flowIn(t) - flowOut(t), 0);
  const sold = real.filter(c => c.status === "sold");
  const realAvg = avgDaysToSell(real); const avgDays = Math.max(14, realAvg || 21);
  const bought = real.filter(c => !c.sor).map(c => carFigures(c, txs, S.settings).cost).filter(x => x > 0);
  const avgBuy = bought.length ? Math.round(bought.reduce((a, b) => a + b, 0) / bought.length) : 800;
  const margins = sold.map(c => carFigures(c, txs, S.settings).profit).filter(x => x != null);
  const avgMargin = margins.length ? Math.round(margins.reduce((a, b) => a + b, 0) / margins.length) : P.margin;
  const handoverDate = c => { const h = hos.find(h => h.car_id === c.id && h.delivery_date); const e = evs.find(e => e.car_id === c.id && ["handover", "collection", "delivery"].includes(e.type) && e.date >= todayISO()); return (e && e.date) || (h && h.delivery_date) || null; };
  // Money in and out, dated
  const events = [];
  for (const c of sold) { const f = carFigures(c, txs, S.settings); if (f.owed > 0) events.push({ d: handoverDate(c) || todayISO(), amt: f.owed, what: `Balance due: ${c.stock_id || c.reg} ${carTitle(c)}`, firm: true }); if (f.ownerOwed > 0) events.push({ d: todayISO(), amt: -f.ownerOwed, what: `Pay sale-or-return owner: ${c.stock_id || c.reg}`, firm: true }); }
  for (const c of real.filter(c => ["available", "reserved", "in_prep", "draft"].includes(c.status) || !["sold"].includes(c.status))) {
    if (c.status === "sold") continue;
    const f = carFigures(c, txs, S.settings); const ask = Number(c.asking_price) || 0; if (!ask) continue;
    const dep = f.received - f.refunds;
    let d = handoverDate(c); let firm = !!d;
    if (!d) { const age = ageDays(c); d = iso(new Date(today.getTime() + Math.max(7, avgDays - age) * DAY)); }
    events.push({ d, amt: ask - dep, what: `${c.status === "reserved" ? "Reserved, balance" : "Expected sale"}: ${c.stock_id || c.reg} ${carTitle(c)} at ${money(ask)}`, firm });
    if (c.sor) events.push({ d, amt: -(Number(c.sor_payout) || 0), what: `Pay sale-or-return owner: ${c.stock_id || c.reg}`, firm });
  }
  const weeks = 8, drawTotal = (Number(P.people) || 0) * (Number(P.drawings_each) || 0), ovh = Number(P.overheads) || 0;
  for (let m = 0; m < 3; m++) { const d = new Date(today.getFullYear(), today.getMonth() + m + 1, 0); if (drawTotal) events.push({ d: iso(d), amt: -drawTotal, what: `Drawings (${P.people} × ${money(P.drawings_each)})`, firm: true }); if (ovh) events.push({ d: iso(d), amt: -ovh, what: "Overheads", firm: true }); }
  events.sort((a, b) => a.d.localeCompare(b.d));
  const rows = []; let run = cashNow;
  for (let w = 0; w < weeks; w++) {
    const a = new Date(today.getTime() + w * 7 * DAY), b = new Date(a.getTime() + 6 * DAY);
    const evw = events.filter(e => e.d >= iso(a) && e.d <= iso(b) || (w === 0 && e.d < iso(a)));
    const inn = evw.filter(e => e.amt > 0).reduce((x, e) => x + e.amt, 0), out = evw.filter(e => e.amt < 0).reduce((x, e) => x - e.amt, 0);
    run += inn - out; rows.push({ a, b, inn, out, end: run, ev: evw });
  }
  // Safe to spend at each point = lowest future balance from there on, minus the reserve
  for (let i = 0; i < rows.length; i++) rows[i].free = Math.max(0, Math.min(...rows.slice(i).map(r => r.end)) - Number(P.reserve));
  // today: only money already in the bank, and never so much that a later week dips below the reserve
  const spendNow = Math.max(0, Math.min(cashNow - Number(P.reserve), rows.length ? Math.min(...rows.map(r => r.end)) - Number(P.reserve) : Infinity));
  const firstBig = rows.findIndex(r => r.free > spendNow + 300);
  const need = Math.ceil((drawTotal + ovh) / Math.max(1, Number(P.margin)));
  const last30 = sold.filter(c => c.sold_date && (today - new Date(c.sold_date + "T12:00")) / DAY <= 30).length;
  const fmtW = r => `${r.a.getDate()} ${r.a.toLocaleDateString("en-GB", { month: "short" })}`;
  const maxAbs = Math.max(1, ...rows.map(r => Math.abs(r.end)));
  const set = P.cash_date;
  return {
    title: "Planner",
    html: `<div class="chips seg" role="tablist" style="margin-bottom:12px">${moneyTabs("planner")}</div>
    ${!set ? `<div class="flag amber"><b>Start here:</b> put in how much cash the business has right now (bank plus cash in hand). Everything below works from that number.</div>` : ""}
    <div class="kpis big4">
      <div class="kpi hero"><span class="k">You can spend on stock today</span><span class="v">${money(spendNow)}</span><span class="muted">${spendNow ? `about ${Math.max(0, Math.floor(spendNow / avgBuy))} car${Math.floor(spendNow / avgBuy) === 1 ? "" : "s"} at your average ${money(avgBuy)} bought and prepped` : "hold off buying until money comes in"}</span></div>
      <div class="kpi"><span class="k">Cash now</span><span class="v ${cashNow < 0 ? "neg" : ""}">${money(cashNow)}</span><span class="muted">${set ? `from ${fmtDay(P.cash_date + "T12:00")}, plus car money since` : "not set yet"}</span></div>
      <div class="kpi"><span class="k">Coming in, 8 weeks</span><span class="v">${money(events.filter(e => e.amt > 0 && e.d <= iso(rows[rows.length - 1].b)).reduce((x, e) => x + e.amt, 0))}</span><span class="muted">balances owed + stock selling</span></div>
      <div class="kpi"><span class="k">Cars a month you need</span><span class="v">${need}</span><span class="muted">to cover ${money(drawTotal + ovh)}/month at ${money(P.margin)} a car · ${last30} sold in the last 30 days</span></div>
    </div>
    ${firstBig > 0 ? `<div class="flag green">From the week of <b>${fmtW(rows[firstBig])}</b> you can spend up to <b>${money(rows[firstBig].free)}</b>, once ${rows.slice(0, firstBig + 1).flatMap(r => r.ev).filter(e => e.amt > 0).slice(0, 2).map(e => esc(e.what.split(":")[1]?.trim().split(" at ")[0] || e.what)).join(" and ")} pay${""}.</div>` : ""}
    <section class="panel"><h2>Next 8 weeks</h2>
      <div class="cashbars">${rows.map(r => `<div><i style="height:${Math.max(4, Math.round(Math.abs(r.end) / maxAbs * 100))}%" class="${r.end < Number(P.reserve) ? "low" : ""}"></i><small>${fmtW(r)}</small></div>`).join("")}</div>
      <div style="overflow-x:auto;margin:10px -16px 0"><table class="t"><thead><tr><th>Week</th><th class="r">In</th><th class="r">Out</th><th class="r">Cash at end</th><th class="r">Free to spend</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${fmtW(r)}</td><td class="r">${r.inn ? money(r.inn) : "–"}</td><td class="r">${r.out ? money(r.out) : "–"}</td><td class="r ${r.end < 0 ? "neg" : ""}"><b>${money(r.end)}</b></td><td class="r">${money(r.free)}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="muted">"Free to spend" keeps your ${money(P.reserve)} reserve and makes sure you can still pay drawings and bills later in the 8 weeks. Unsold cars are assumed to sell at asking after ${avgDays} days in stock${realAvg && realAvg < 14 ? ` (your average so far is ${realAvg}, but planning on 14 keeps it safe)` : realAvg ? " (your average)" : ""}. Booked handovers in the Diary use their real dates.</p>
    </section>
    <details class="panel acc" ${secOpen("pl-ev") ? "open" : ""} id="pl-ev"><summary><h2>What's coming in and out</h2><span class="muted">${events.filter(e => e.d <= iso(rows[rows.length - 1].b)).length} items</span></summary>
      ${events.filter(e => e.d <= iso(rows[rows.length - 1].b)).map(e => `<div class="ditem"><i style="background:${e.amt > 0 ? "#087C70" : "#C62828"}"></i><span class="tm">${fmtDay(e.d + "T12:00").split(" ").slice(0, 2).join(" ")}</span><span class="grow"><b>${e.amt > 0 ? "+" : "−"}${money(Math.abs(e.amt))}</b><small>${esc(e.what)}${e.firm ? "" : " · estimate"}</small></span></div>`).join("") || `<p class="muted">Nothing yet.</p>`}
    </details>
    <section class="panel"><h2>Buying guide</h2>
      <div class="grid2">
        <div><span class="muted">Max to pay for a car you'll sell at £2,000</span><b class="big">${money(Math.max(0, 2000 - P.margin))}</b></div>
        <div><span class="muted">Max to pay for a car you'll sell at £3,000</span><b class="big">${money(Math.max(0, 3000 - P.margin))}</b></div>
        <div><span class="muted">Your average profit a car so far</span><b class="big">${money(avgMargin)}</b></div>
        <div><span class="muted">Average days to sell so far</span><b class="big">${realAvg ?? "–"}</b></div>
      </div>
      <p class="muted">Max to pay includes prep. It keeps your ${money(P.margin)} target profit on every car.</p>
    </section>
    <details class="panel acc" ${!set || secOpen("pl-set") ? "open" : ""} id="pl-set"><summary><h2>Your numbers</h2><span class="muted">change any time</span></summary>
      <form id="plf" class="grid">
        <div class="btns"><label class="f">Cash in the business now (£)<input class="i" name="cash" inputmode="decimal" value="${esc(P.cash || "")}" placeholder="bank + cash in hand"></label><label class="f">As of<input class="i" type="date" name="cash_date" value="${esc(P.cash_date || todayISO())}"></label></div>
        <div class="btns"><label class="f">Always keep in reserve (£)<input class="i" name="reserve" inputmode="decimal" value="${esc(P.reserve)}"></label><label class="f">Overheads a month (£) <span class="hint">rent, insurance, fuel, ads</span><input class="i" name="overheads" inputmode="decimal" value="${esc(P.overheads)}"></label></div>
        <div class="btns"><label class="f">People taking drawings<input class="i" name="people" inputmode="numeric" value="${esc(P.people)}"></label><label class="f">Each, a month (£)<input class="i" name="drawings_each" inputmode="decimal" value="${esc(P.drawings_each)}"></label></div>
        <label class="f">Target profit a car (£)<input class="i" name="margin" inputmode="decimal" value="${esc(P.margin)}"></label>
        <button class="btn primary block">Save</button>
      </form>
    </details>`,
    mount() {
      $$("details.acc").forEach(d => d.ontoggle = () => secSave(d.id, d.open));
      $("#plf").onsubmit = async e => { e.preventDefault(); const d = formData(e.target); const n = k => Number(String(d[k] || "").replace(/[£,\s]/g, "")) || 0;
        const planner = { cash: n("cash"), cash_date: d.cash_date || todayISO(), reserve: n("reserve"), overheads: n("overheads"), people: n("people"), drawings_each: n("drawings_each"), margin: n("margin") || 1000 };
        await S.store.update("settings", S.settings.id, { planner }); S.settings.planner = planner; await audit("planner_updated", planner); toast("Saved"); render(); };
    },
  };
}

/* ---------------- Pricing: market check, fixed prices, days-in-stock ladder ---------------- */
function pricingFor(c, txs) {
  const f = carFigures(c, txs, S.settings);
  const pr = priceCar(c, f.cost, S.settings);
  const ld = ladder(c, pr, S.settings);
  return { f, pr, ld };
}
const ageTone = d => d >= 45 ? "red" : d >= 21 ? "amber" : "ok";
const ageTag = (d, label = "days") => `<span class="age ${ageTone(d)}" title="Days in stock">${d} ${label}</span>`;
const posTag = p => p ? `<span class="tag pos ${p.tone}">${esc(p.label)}</span>` : "";

function marketBar(pr) {
  const m = pr.market; if (!m) return "";
  const lo = Math.min(m.min, pr.asking || m.min, pr.rec, pr.floor || m.min), hi = Math.max(m.max, pr.asking || 0, pr.rec);
  const span = Math.max(1, hi - lo), pc = v => Math.max(0, Math.min(100, (v - lo) / span * 100)), at = v => `${pc(v).toFixed(1)}%`;
  const edge = v => pc(v) < 14 ? " l" : pc(v) > 86 ? " r" : "";
  return `<div class="mbar" role="img" aria-label="Market from ${money(m.min)} to ${money(m.max)}. Middle half ${money(m.low)} to ${money(m.high)}.${pr.asking ? ` Your price ${money(pr.asking)}.` : ""} Recommended ${money(pr.rec)}.">
    <div class="track"><span class="band" style="left:${at(m.low)};width:calc(${at(m.high)} - ${at(m.low)})"></span>
    ${pr.floor ? `<span class="pin floor${edge(pr.floor)}" style="left:${at(pr.floor)}"><em>Floor ${money(pr.floor)}</em></span>` : ""}
    <span class="pin rec${edge(pr.rec)}" style="left:${at(pr.rec)}"><em>Recommended ${money(pr.rec)}</em></span>
    ${pr.asking ? `<span class="pin ask${edge(pr.asking)}" style="left:${at(pr.asking)}"><em>Yours ${money(pr.asking)}</em></span>` : ""}</div>
    <div class="ends"><span>${money(lo)}</span><span>Shaded: middle half of the market, ${money(m.low)} to ${money(m.high)}</span><span>${money(hi)}</span></div></div>`;
}

function pricingPanel(c, pr, ld) {
  const sold = c.status === "sold";
  if (sold || c.status === "returned") return "";
  const comps = Array.isArray(c.comps) ? c.comps : [];
  const stale = comps.length && comps.every(x => x.at && daysSince(x.at) > 30);
  const basisNote = { market: `Based on ${pr.market?.count} similar cars for sale, adjusted to this car's year, mileage and condition.`, thin: `Only ${pr.market?.count} similar car${pr.market?.count > 1 ? "s" : ""} found, so treat this as a rough guide. Add at least 3 for a proper market price.`, cost: "No similar cars added yet, so this is cost plus your target profit. Add comparables to price it to the market." }[pr.basis];
  const auto = c.auto_price !== false && pr.ps.auto;
  const stepState = s => s.i <= ld.applied ? `<span class="tag sent">Done</span>` : ld.due && s.i === ld.due.i ? `<span class="tag failed">Due now</span>` : ld.next && s.i === ld.next.i ? `<span class="tag prepared">Next</span>` : s.i <= ld.dueIdx ? `<span class="tag closed">Skipped</span>` : "";
  return `<details class="panel acc" id="cs-price" ${secOpen("cs-price") || !c.asking_price || ld.due ? "open" : ""}><summary><h2>Pricing</h2><span class="muted">${c.asking_price ? `${money(c.asking_price)}${pr.profitAtAsking != null ? ` · ${money(pr.profitAtAsking)} profit` : ""}` : `recommended ${money(pr.rec)}`}${ld.due ? " · <b>price drop due</b>" : ""}</span></summary>
    <div class="ptiles">
      <div class="hero"><span class="k">Recommended price</span><span class="v">${money(pr.rec)}</span><span class="s">${pr.profitAtRec != null ? `${money(pr.profitAtRec)} profit${pr.basis !== "cost" && pr.profitAtRec < pr.ps.target_margin ? ` · ${money(pr.ps.target_margin - pr.profitAtRec)} under your target: the market won't pay more, so it was bought too dear` : ""}` : "add the purchase price to see profit"}</span></div>
      <div><span class="k">Your price</span><span class="v">${c.asking_price ? money(c.asking_price) : "Not set"}</span><span class="s">${pr.profitAtAsking != null ? `${money(pr.profitAtAsking)} profit` : ""} ${posTag(pr.position)}</span></div>
      <div><span class="k">Floor</span><span class="v">${pr.floor ? money(pr.floor) : "–"}</span><span class="s">${pr.floor ? `cost + ${money(pr.ps.min_margin)}, never below` : "needs the purchase price"}</span></div>
    </div>
    <p class="muted" style="margin:0">${basisNote}${stale ? " <b>These comparables are over a month old: check the market again.</b>" : ""}</p>
    ${marketBar(pr)}
    ${pr.options.length ? `<div class="list popts" style="margin:0 -16px">${pr.options.map(o => `<div><div class="grow"><div class="t">${o.label} · ${money(o.price)}</div><div class="s">${esc(o.note)}${o.profit != null ? ` · <b>${money(o.profit)} profit</b>` : ""}${o.belowFloor ? ` · <span class="neg">below your floor</span>` : ""}</div></div><button class="btn sm" data-use="${o.price}" ${o.price === Number(c.asking_price) ? "disabled" : ""}>Use</button></div>`).join("")}</div>` : ""}
    <div class="btns"><button class="btn primary" data-use="${pr.rec}" ${pr.rec === Number(c.asking_price) ? "disabled" : ""}>Use ${money(pr.rec)}</button><button class="btn" id="psetown">Set my own price</button></div>

    <h3 style="margin-top:6px">Similar cars for sale <span class="muted">${comps.length}</span></h3>
    <p class="muted" style="margin:0">Open a search, copy 3 to 6 similar ads (price, year, miles) and paste them in. Dealer ads count most: private ads are lifted ${pr.ps.private_uplift_pct}% to a dealer price.</p>
    <div class="slinks">${searchLinks(c).map(([l, u]) => `<a class="btn sm" href="${u}" target="_blank" rel="noopener">${l} ↗</a>`).join("")}</div>
    <div class="btns"><button class="btn primary" id="pauto2" type="button">Find similar cars automatically</button><button class="btn" id="pcomps">${comps.length ? "Add or edit by hand" : "Add by hand"}</button></div>
    <p class="muted" style="margin:0">${c.market_auto_at ? `Last automatic check ${fmtDate(c.market_auto_at)}: ${c.market_auto_count || 0} found on eBay. It refreshes itself every 7 days.` : "The automatic check searches live eBay listings for the same make and model within 2 years and 60,000 miles, skipping spares or repairs and write-offs."}${(() => { try { const off = localStorage.getItem("mw-market-off"); return off ? ` <b class="neg">${esc(off)}</b>` : ""; } catch { return ""; } })()}</p>
    ${pr.comps.length ? `<details class="how"><summary>How the price was worked out</summary>
      <table class="t"><thead><tr><th>Similar car</th><th class="r">Advertised</th><th class="r">As if it were ours</th></tr></thead><tbody>
      ${pr.comps.map(x => `<tr><td>${[x.year, x.mileage ? Number(x.mileage).toLocaleString("en-GB") + " mi" : "", x.seller === "private" ? "private" : "dealer", x.source, x.auto ? "auto" : ""].filter(Boolean).map(esc).join(" · ")}${x.url ? ` <a href="${esc(x.url)}" target="_blank" rel="noopener">ad ↗</a>` : ""}${x.lines.length ? `<div class="muted">${x.lines.map(([k, v]) => `${esc(k)} ${v >= 0 ? "+" : "−"}${money(Math.abs(v))}`).join("; ")}</div>` : ""}</td><td class="r num">${money(x.price)}</td><td class="r num">${money(x.adjusted)}</td></tr>`).join("")}
      </tbody></table>
      ${pr.mods.length ? `<p class="muted">This car: ${pr.mods.map(([k, v]) => `${esc(k)} ${v > 0 ? "+" : ""}${v}%`).join(" · ")} (applied to the market figures).</p>` : ""}
      <p class="muted">Rules: ${pr.ps.year_pct}% per year, ${pr.ps.mile_pct_per_10k}% per 10,000 miles, launch at ${pr.ps.launch_pctl}% up the market, prices end in ${pr.ps.ending === "none" ? "round tens" : pr.ps.ending.replace("/", " or ")}${pr.ps.snap_bands ? `, just under each £${pr.ps.band} search band` : ""}. Change them in Admin > Pricing rules.</p>
    </details>` : ""}

    <h3 style="margin-top:6px">Price drops while it's for sale</h3>
    ${c.asking_price ? `<p class="muted" style="margin:0">${ld.from ? `On sale ${ld.onSale} day${ld.onSale === 1 ? "" : "s"} (since ${fmtDate(ld.from)}), from a launch price of ${money(ld.launch)}.` : "The ladder starts when the car goes on sale."} ${auto ? "Drops happen automatically and the website updates." : "Drops wait for you to approve them."}</p>
    <table class="t ladder"><thead><tr><th>Day</th><th>Date</th><th class="r">Price</th><th class="r">Profit</th><th></th></tr></thead><tbody>
      <tr><td>0</td><td>${ld.from ? fmtDate(ld.from) : "–"}</td><td class="r num">${money(ld.launch)}</td><td class="r num">${pr.cost ? money(ld.launch - pr.cost) : "–"}</td><td>Launch</td></tr>
      ${ld.steps.map(s => `<tr class="${ld.due && s.i === ld.due.i ? "due" : ""}"><td>${s.day}</td><td>${s.date ? fmtDate(s.date) : "–"}</td><td class="r num">${money(s.price)}</td><td class="r num">${pr.cost ? money(s.price - pr.cost) : "–"}</td><td>${esc(s.label)}${s.floor ? " (floor)" : ""} ${stepState(s)}</td></tr>`).join("")}
    </tbody></table>
    ${ld.due ? `<button class="btn primary block" id="pdue">Drop to ${money(ld.due.price)} now</button>` : ""}
    ${ld.tradeOut ? `<div class="flag red"><b>On sale ${ld.onSale} days.</b> ${money(pr.cost)} is tied up in it. Think about trading it out or sending it to auction to free the cash for a fresher car.</div>` : ""}
    <label class="row"><input type="checkbox" id="pauto" ${c.auto_price !== false ? "checked" : ""} ${pr.ps.auto ? "" : "disabled"}> Drop this car's price automatically${pr.ps.auto ? "" : " (turned off for all cars in Admin)"}</label>` : `<p class="muted" style="margin:0">Set a price first.</p>`}
    ${(c.price_history || []).length ? `<details class="how"><summary>Price history</summary><div class="calc">${[...c.price_history].reverse().map(h => `<div class="l"><span>${fmtDate(h.at)} · ${esc(h.reason || "")}${h.by === "auto" ? " (automatic)" : ""}</span><span class="num">${h.from ? money(h.from) + " → " : ""}${money(h.to)}</span></div>`).join("")}</div></details>` : ""}
  </details>`;
}

// Change a car's price, keep the history and restart the ladder from today when it's on sale.
async function setPrice(c, price, reason, { step = null, by = S.user.email } = {}) {
  price = Math.round(Number(price)); if (!price || price < 0) return;
  const cur = await S.store.get("cars", c.id);
  const hist = [...(cur.price_history || []), { at: nowIso(), from: Number(cur.asking_price) || null, to: price, reason, by }];
  const patch = { asking_price: price, price_history: hist.slice(-40) };
  if (step == null) { patch.price_launch = price; patch.price_step = -1; if (cur.status === "available" || cur.published) patch.price_launch_at = todayISO(); }
  else { patch.price_step = step; if (!cur.price_launch) patch.price_launch = Number(cur.asking_price) || price; if (!cur.price_launch_at) patch.price_launch_at = onSaleFrom(cur); }
  if (cur.published) patch.web_dirty = true;
  await S.store.update("cars", c.id, patch);
  await audit(by === "auto" ? "price_auto" : "price_set", { car_id: c.id, from: cur.asking_price, to: price, reason });
  return { ...cur, ...patch };
}
async function pushPrice(carId) {
  if (S.mode !== "github") return false;
  const cur = await S.store.get("cars", carId); if (!cur.published || OUT.includes(cur.status)) return false;
  await syncWebsite(carId); return true;
}

function mountPricing(c, pr, ld) {
  const box = $("#cs-price"); if (!box) return;
  $$("[data-use]", box).forEach(b => b.onclick = async () => {
    const p = Number(b.dataset.use);
    const low = pr.floor && p < pr.floor && !confirm(`${money(p)} is below your floor of ${money(pr.floor)}. Use it anyway?`); if (low) return;
    await setPrice(c, p, "Price set from the market check");
    try { if (await pushPrice(c.id)) toast(`Price set to ${money(p)}. Website updated.`); else toast(`Price set to ${money(p)}`); } catch (e) { toast("Price saved, website not updated: " + e.message, true); }
    render();
  });
  const own = $("#psetown"); if (own) own.onclick = () => sheet(`<h2>Set the price</h2><form id="pf" style="display:grid;gap:12px">
      <label class="f">Price (£)<input class="i" name="price" type="number" inputmode="numeric" value="${esc(c.asking_price || pr.rec)}" required></label>
      <p class="muted" id="pmsg"></p>
      <label class="f">Why <span class="hint">optional, kept in the price history</span><input class="i" name="reason" placeholder="e.g. new tyres fitted"></label>
      <button class="btn primary block">Save price</button><button class="btn block" type="button" data-close>Cancel</button></form>`, (el, close) => {
      const f = $("#pf", el); const msg = () => { const p = Number(f.price.value) || 0; $("#pmsg", el).innerHTML = p ? `${pr.cost ? `Profit <b>${money(p - pr.cost)}</b>. ` : ""}Shop price: <b>${money(shopPrice(p, pr.ps, "near"))}</b>.${pr.floor && p < pr.floor ? ` <span class="neg">Below your floor of ${money(pr.floor)}.</span>` : ""}${pr.market ? ` ${esc(positionOf(p, pr.market).label)}.` : ""}` : ""; };
      f.price.oninput = msg; msg();
      f.onsubmit = async e => { e.preventDefault(); const d = formData(f); close(); await setPrice(c, d.price, d.reason || "Price set by hand"); try { if (await pushPrice(c.id)) toast("Price saved. Website updated."); else toast("Price saved"); } catch (err) { toast("Price saved, website not updated: " + err.message, true); } render(); };
    });
  const pc = $("#pcomps"); if (pc) pc.onclick = () => compsSheet(c);
  const pa2 = $("#pauto2"); if (pa2) pa2.onclick = async () => { pa2.disabled = true; pa2.textContent = "Searching eBay…"; try { const n = await fetchMarket(c); toast(n ? `${n} similar car${n > 1 ? "s" : ""} found. Prices updated.` : "No close matches on eBay right now. Add some by hand.", !n); render(); } catch (e) { try { if (/switched on|access|sign-in failed/i.test(e.message)) localStorage.setItem("mw-market-off", e.message); } catch { } toast(e.message, true); pa2.disabled = false; pa2.textContent = "Find similar cars automatically"; } };
  const pd = $("#pdue"); if (pd) pd.onclick = async () => { pd.disabled = true; await setPrice(c, ld.due.price, `Day ${ld.due.day} drop (${ld.due.label})`, { step: ld.due.i }); try { if (await pushPrice(c.id)) toast(`Dropped to ${money(ld.due.price)}. Website updated.`); else toast(`Dropped to ${money(ld.due.price)}`); } catch (e) { toast("Price saved, website not updated: " + e.message, true); } render(); };
  const pa = $("#pauto"); if (pa) pa.onchange = async e => { await S.store.update("cars", c.id, { auto_price: e.target.checked }); toast(e.target.checked ? "Price drops are automatic for this car" : "Price drops will wait for you"); };
}

function compsSheet(c) {
  const rows = (Array.isArray(c.comps) ? c.comps : []).map(x => ({ ...x }));
  const rowHtml = (x, i) => `<div class="crow" data-i="${i}">
    <label class="f">Price<input class="i" name="price" type="number" inputmode="numeric" value="${esc(x.price ?? "")}"></label>
    <label class="f">Year<input class="i" name="year" type="number" inputmode="numeric" value="${esc(x.year ?? "")}"></label>
    <label class="f">Miles<input class="i" name="mileage" type="number" inputmode="numeric" value="${esc(x.mileage ?? "")}"></label>
    <label class="f">Seller<select class="i" name="seller"><option value="dealer" ${x.seller !== "private" ? "selected" : ""}>Dealer</option><option value="private" ${x.seller === "private" ? "selected" : ""}>Private</option></select></label>
    <button class="btn sm danger" type="button" data-del="${i}" aria-label="Remove">✕</button></div>`;
  sheet(`<h2>Similar cars for sale</h2>
    <p class="muted">Paste ad text from Autotrader, eBay, Facebook or Gumtree. Each price starts a new car, and the year and miles near it are picked up. Or type them in below.</p>
    <textarea class="i" id="cpaste" placeholder="£1,490  2009  103,000 miles&#10;£1,590  2009  100,000 miles  private"></textarea>
    <button class="btn" type="button" id="cparse">Read the pasted ads</button>
    <div id="crows" class="crows"></div>
    <button class="btn" type="button" id="cadd">Add a car by hand</button>
    <button class="btn primary block" id="csave">Save similar cars</button><button class="btn block" type="button" data-close>Cancel</button>`, (el, close) => {
    const paint = () => { $("#crows", el).innerHTML = rows.length ? rows.map(rowHtml).join("") : `<p class="muted">None yet.</p>`; $$("[data-del]", el).forEach(b => b.onclick = () => { read(); rows.splice(Number(b.dataset.del), 1); paint(); }); };
    const read = () => $$(".crow", el).forEach(r => { const i = Number(r.dataset.i); const g = n => r.querySelector(`[name=${n}]`).value; Object.assign(rows[i], { price: Number(g("price")) || null, year: Number(g("year")) || null, mileage: Number(g("mileage")) || null, seller: g("seller") }); });
    paint();
    $("#cparse", el).onclick = () => { read(); const found = parseComps($("#cpaste", el).value); if (!found.length) return toast("No prices found. Each car needs a £ price.", true); rows.push(...found.map(x => ({ ...x, at: todayISO() }))); $("#cpaste", el).value = ""; paint(); toast(`${found.length} car${found.length > 1 ? "s" : ""} read. Check the years and miles.`); };
    $("#cadd", el).onclick = () => { read(); rows.push({ price: null, year: c.year || null, mileage: null, seller: "dealer", at: todayISO() }); paint(); };
    $("#csave", el).onclick = async () => { read(); const clean = rows.filter(x => x.price > 0).map(x => ({ ...x, at: x.at || todayISO() })); close(); await S.store.update("cars", c.id, { comps: clean, comps_at: todayISO() }); await audit("comps_saved", { car_id: c.id, count: clean.length }); toast(`${clean.length} similar car${clean.length === 1 ? "" : "s"} saved`); render(); };
  });
}

// Apply any price drops that are due, once a day, on whichever phone opens the Desk first.
async function runLadder({ force = false } = {}) {
  const ps = pricingSettings(S.settings); if (!ps.auto && !force) return [];
  const key = "mw-ladder-" + todayISO();
  try { if (!force && localStorage.getItem(key)) return []; localStorage.setItem(key, "1"); } catch { }
  const [carsL, txs] = await Promise.all([S.store.list("cars"), S.store.list("transactions")]);
  const done = [];
  for (const c of carsL.filter(c => c.status === "available" && (!c.sample || !S.live) && (force || c.auto_price !== false))) {
    const { ld } = pricingFor(c, txs);
    if (!ld.due) continue;
    await setPrice(c, ld.due.price, `Day ${ld.due.day} drop (${ld.due.label})`, { step: ld.due.i, by: force ? S.user.email : "auto" });
    let web = false; try { web = await pushPrice(c.id); } catch (e) { console.warn(e); }
    done.push({ c, to: ld.due.price, web });
  }
  if (done.length) toast(`${done.length} price drop${done.length > 1 ? "s" : ""} applied: ${done.map(d => `${d.c.stock_id || d.c.reg} → ${money(d.to)}`).join(", ")}`);
  return done;
}


/* ---------------- Getting a car on sale ("time to line") ---------------- */
// What still stands between this car and being properly on sale. Each item links to the tab that fixes it.
function readiness(c, photos, txs) {
  const have = new Set(photos.filter(p => p.car_id === c.id).map(p => p.slot));
  const items = [
    ["Purchase price recorded", c.sor || txs.some(t => t.car_id === c.id && t.type === "purchase"), "money"],
    ["Photos taken (exterior, interior, dash, boot)", ["exterior", "interior", "dashboard", "boot"].every(k => have.has(k)), "photos"],
    ...(() => { const m = motState(c, S.settings); return [[m.key === "unknown" ? "MOT checked" : m.needs ? `Fresh MOT (${m.label.toLowerCase()})` : `MOT: ${m.label.replace(/^MOT /, "")}`, !m.needs && m.key !== "unknown", "details"]]; })(),
    ...(c.recall === "Yes" ? [["Safety recall fixed (DVSA shows one outstanding)", !!c.recall_fixed, "details"]] : []),
    ["Price set", !!c.asking_price, "price"],
    ["Market checked (3+ similar cars)", (c.comps || []).length >= 3, "price"],
    ["Description written", !!(c.description || "").trim(), "advert"],
    ["On the website", !!c.published && !c.web_dirty, "advert"],
  ];
  return { items, done: items.filter(i => i[1]).length, total: items.length };
}
const prepDays = c => c.status === "preparing" ? ageDays(c) : (() => { const s = c.purchase_date || (c.created_at || "").slice(0, 10), e = (c.price_launch_at || c.published_at || "").slice(0, 10); return s && e ? daysSince(s, e) : null; })();
const p2m = pr => pr.market && pr.asking ? Math.round(pr.asking / pr.market.mid * 100) : null;
const p2mTag = v => v == null ? `<span class="muted">–</span>` : `<span class="p2m ${v > 105 ? "red" : v < 92 ? "amber" : "ok"}" title="Price to market: your price as a % of the market middle">${v}%</span>`;

function verdictCard(c, pr, ld, compact = false) {
  const v = verdict(c, pr, ld); if (!v) return "";
  const btn = v.action ? (v.action.drop ? `<button class="btn primary" data-vdrop>${esc(v.action.text)}</button>` : `<button class="btn primary" data-vprice="${v.action.price}">${esc(v.action.text)}</button>`) : "";
  return `<div class="verdict ${v.tone}"><div class="grow"><span class="vk">Price check</span><b>${esc(v.label)}</b><p>${esc(v.advice)}</p></div><div class="vbtns">${btn}${compact ? "" : `<a class="btn" href="#car/${c.id}/price">Pricing</a>`}</div></div>`;
}
function mountVerdict(c, pr, ld, root = document) {
  $$("[data-vprice]", root).forEach(b => b.onclick = async e => { e.preventDefault(); const p = Number(b.dataset.vprice); b.disabled = true; await setPrice(c, p, "Price set from the price check"); try { if (await pushPrice(c.id)) toast(`Price set to ${money(p)}. Website updated.`); else toast(`Price set to ${money(p)}`); } catch (err) { toast("Price saved, website not updated: " + err.message, true); } render(); });
  $$("[data-vdrop]", root).forEach(b => b.onclick = async e => { e.preventDefault(); b.disabled = true; await setPrice(c, ld.due.price, `Day ${ld.due.day} drop (${ld.due.label})`, { step: ld.due.i }); try { if (await pushPrice(c.id)) toast(`Dropped to ${money(ld.due.price)}. Website updated.`); else toast(`Dropped to ${money(ld.due.price)}`); } catch (err) { toast("Price saved, website not updated: " + err.message, true); } render(); });
}

/* ---------------- Stock dashboard ---------------- */
// One screen for the stock: how healthy it is, what needs a decision, and every car with its price verdict.
async function stockDash(filter) {
  const [list, photos, txs, leadsAll] = await Promise.all(["cars", "photos", "transactions", "leads"].map(t => S.store.list(t)));
  const ps = pricingSettings(S.settings);
  const sample = !S.live;
  const pool = list.filter(c => sample || !c.sample);
  const stock = pool.filter(c => !OUT.includes(c.status)).map(c => { const { f, pr, ld } = pricingFor(c, txs); return { c, f, pr, ld, v: verdict(c, pr, ld), days: ageDays(c), rd: readiness(c, photos, txs), leads: leadsAll.filter(l => l.car_id === c.id && l.stage !== "closed").length, p2m: p2m(pr) }; });
  const sold = soldRows(pool, txs, S.settings).filter(r => r.days != null);
  const tot = (a, fn) => a.reduce((t, x) => t + (Number(fn(x)) || 0), 0);
  // headline numbers
  const tied = tot(stock, x => x.f.cashTied);
  const avgDays = stock.length ? Math.round(tot(stock, x => x.days) / stock.length) : 0;
  const withP2M = stock.filter(x => x.p2m != null), avgP2M = withP2M.length ? Math.round(tot(withP2M, x => x.p2m) / withP2M.length) : null;
  const priced = stock.filter(x => x.pr.profitAtAsking != null), expProfit = tot(priced, x => x.pr.profitAtAsking), perCar = priced.length ? Math.round(expProfit / priced.length) : 0;
  const recent = sold.filter(r => daysSince(r.car.sold_date) <= 90);
  const daysToSell = recent.length ? Math.round(tot(recent, r => r.days) / recent.length) : null;
  const prepDone = pool.filter(c => c.status !== "preparing").map(prepDays).filter(d => d != null);
  const avgPrep = prepDone.length ? Math.round(prepDone.reduce((a, b) => a + b, 0) / prepDone.length) : null;
  const soldPerMonth = recent.length ? Math.round(recent.length / 3 * 10) / 10 : 0;
  const turn = stock.length && soldPerMonth ? Math.round(soldPerMonth * 12 / stock.length * 10) / 10 : null;
  const roi = recent.filter(r => r.f.cost > 0 && r.days > 0).map(r => r.f.profit / r.f.cost * 365 / Math.max(7, r.days) * 100);
  // decisions: reprice, prepare, dispose, check
  const groups = [
    ["reprice", "Reprice", "The price needs to change", stock.filter(x => x.c.status !== "preparing" && ["drop", "over", "under", "set"].includes(x.v?.key))],
    ["prepare", "Prepare", "Get these on sale", stock.filter(x => x.c.status === "preparing")],
    ["mot", "Fresh MOT", `MOT ends within ${ps.mot_months} months: MOT it before it sells`, stock.filter(x => motState(x.c, S.settings).needs || (x.c.recall === "Yes" && !x.c.recall_fixed))],
    ["dispose", "Move on", "Not selling: trade out or auction", stock.filter(x => x.v?.key === "aged")],
    ["check", "Check the market", "We don't know if the price is right", stock.filter(x => x.v?.key === "check" && x.c.status !== "preparing")],
  ].filter(g => g[3].length);
  // age bands
  const bands = [[0, 15], [16, 30], [31, 45], [46, 60], [61, 9999]].map(([a, b]) => ({ l: b > 999 ? "60+" : `${a}–${b}`, n: stock.filter(x => x.days >= a && x.days <= b).length, tone: a >= 46 ? "red" : a >= 31 ? "amber" : "ok" }));
  const maxBand = Math.max(1, ...bands.map(b => b.n));
  // the list
  const f = filter || "all";
  const chips = [["all", "All stock", stock.length], ["available", "For sale", stock.filter(x => x.c.status === "available").length], ["preparing", "Being prepared", stock.filter(x => x.c.status === "preparing").length], ["reserved", "Reserved", stock.filter(x => x.c.status === "reserved").length], ...VERDICTS.map(([k, l]) => [k, l, stock.filter(x => x.v?.key === k).length]).filter(x => x[2]), ["sold", "Sold", pool.filter(c => c.status === "sold").length]];
  const shownStock = f === "all" ? stock : ["available", "preparing", "reserved"].includes(f) ? stock.filter(x => x.c.status === f) : stock.filter(x => x.v?.key === f);
  const thumbOf = c => { const p = photos.find(p => p.id === c.cover_photo) || photos.filter(p => p.car_id === c.id).sort((a, b) => a.order - b.order)[0]; return p ? photoUrl(p) : ""; };
  const rowsSrc = f === "sold" ? pool.filter(c => c.status === "sold").sort((a, b) => (b.sold_date || "").localeCompare(a.sold_date || "")).slice(0, 40) : shownStock.sort((a, b) => b.days - a.days).map(x => x.c);
  const thumbs = {}; await Promise.all(rowsSrc.map(async c => { thumbs[c.id] = await thumbOf(c); }));
  const byId = new Map(stock.map(x => [x.c.id, x]));
  const soldById = new Map(sold.map(r => [r.car.id, r]));
  const row = c => {
    const x = byId.get(c.id);
    const th = `<div class="thumb" style="${thumbs[c.id] ? `background-image:url('${thumbs[c.id]}')` : ""}">${thumbs[c.id] ? "" : "No photo"}</div>`;
    if (!x) { const r = soldById.get(c.id); return `<a class="srow" href="#car/${c.id}">${th}<div class="grow"><div class="t">${esc(carTitle(c))}</div><div class="s"><span class="plate sm">${esc(c.reg)}</span> ${c.stock_id ? esc(c.stock_id) : ""} · sold ${fmtDate(c.sold_date)}${r ? ` in ${r.days} days` : ""}</div></div><div class="sfig"><span class="num">${money(Number(c.sold_price) || 0)}</span><span class="muted">${r && r.f.profit != null ? `${money(r.f.profit)} profit` : ""}</span></div></a>`; }
    return `<a class="srow" href="#car/${c.id}">${th}<div class="grow"><div class="t">${esc(carTitle(c))}</div>
      <div class="s"><span class="plate sm">${esc(c.reg)}</span> ${c.stock_id ? `<b>${esc(c.stock_id)}</b>` : ""} ${sorTag(c)} ${c.status !== "available" ? `<span class="tag ${c.status}">${stageLabel(CAR_STAGES, c.status)}</span>` : ""}${c.status === "preparing" ? ` <span class="muted">${x.rd.done}/${x.rd.total} ready</span>` : ""}</div>
      <div class="s">${x.v ? `<span class="tag vd ${x.v.tone}">${esc(x.v.label)}</span>` : ""} ${x.leads ? `<span class="muted">${x.leads} enquir${x.leads === 1 ? "y" : "ies"}</span>` : c.status === "available" && x.days >= 14 ? `<span class="muted">no enquiries</span>` : ""}</div></div>
      <div class="sfig">${ageTag(x.days)}<span class="num big2">${c.asking_price ? money(c.asking_price) : "No price"}</span><span class="muted">${x.pr.profitAtAsking != null ? `${money(x.pr.profitAtAsking)} profit` : ""} ${x.p2m != null ? `· ${p2mTag(x.p2m)}` : ""}</span></div></a>`;
  };
  const kpi = (k, v, s, tone = "") => `<div class="kpi ${tone}"><span class="k">${k}</span><span class="v">${v}</span><span class="muted">${s}</span></div>`;
  const decRow = (g, x) => { if (g === "mot") { const m = motState(x.c, S.settings); return `<a href="#car/${x.c.id}/details"><div class="grow"><div class="t">${esc(x.c.stock_id || x.c.reg)} · ${esc(carTitle(x.c))}</div><div class="s">${esc(m.needs ? `${m.label}${x.c.mot_expiry ? ` (${fmtDate(x.c.mot_expiry)})` : ""}. A fresh 12-month MOT costs about ${money(ps.mot_cost)} and buyers pay more for it.` : "")}${x.c.recall === "Yes" && !x.c.recall_fixed ? " Outstanding safety recall: get it fixed at a dealer before selling." : ""}</div></div>${ageTag(x.days)}<span class="chev">›</span></a>`; } const v = x.v; const act = g === "prepare" ? `${x.rd.done}/${x.rd.total} ready · next: ${esc((x.rd.items.find(i => !i[1]) || ["On sale"])[0])}` : esc(v?.advice || ""); const tab = g === "prepare" ? (x.rd.items.find(i => !i[1]) || [, , "overview"])[2] : g === "reprice" || g === "check" ? "price" : "overview";
    return `<a href="#car/${x.c.id}/${tab}"><div class="grow"><div class="t">${esc(x.c.stock_id || x.c.reg)} · ${esc(carTitle(x.c))}</div><div class="s">${act}</div></div>${ageTag(x.days)}<span class="chev">›</span></a>`; };
  return {
    title: "Stock",
    html: `
    <div class="dashtop"><a class="btn primary" href="#car-new">Add car</a>${groups.find(g => g[0] === "reprice")?.[3].some(x => x.v.key === "drop") ? `<button class="btn" id="applyall">Apply due price drops</button>` : ""}</div>
    <div class="kpis">
      ${kpi("In stock", stock.length, `${money(tied)} of your cash tied up`)}
      ${kpi("Average days in stock", avgDays, `aim for under 45 · ${stock.filter(x => x.days > 45).length} over`, avgDays > 45 ? "warn" : "")}
      ${kpi("Price to market", avgP2M != null ? avgP2M + "%" : "–", avgP2M != null ? `100% = middle of the market · ${withP2M.length} of ${stock.length} checked` : "add similar cars to see this")}
      ${kpi("Profit in stock", money(expProfit), priced.length ? `${money(perCar)} a car vs ${money(ps.target_margin)} target` : "set prices to see this", priced.length && perCar < ps.target_margin ? "warn" : "")}
    </div>
    <div class="cols"><div class="col">
      <section class="panel tight"><div class="phead"><h2>Needs a decision</h2><span class="muted">${groups.reduce((t, g) => t + g[3].length, 0) || "nothing"}</span></div>
        ${groups.length ? groups.map(([k, l, sub, xs]) => `<div class="dgroup"><div class="dg"><b>${l}</b><span class="muted">${sub}</span><span class="cnt">${xs.length}</span></div><div class="list">${xs.map(x => decRow(k, x)).join("")}</div></div>`).join("") : `<div class="empty">Every car is priced right and on sale. Nothing to decide.</div>`}
      </section>
    </div><div class="col">
      <section class="panel"><div class="row between"><h2>Stock age</h2><span class="muted">days since bought</span></div>
        <div class="agebars" role="img" aria-label="${bands.map(b => `${b.l} days: ${b.n}`).join(", ")}">${bands.map(b => `<div><span class="n">${b.n}</span><i class="${b.tone}" style="height:${Math.round(b.n / maxBand * 100)}%"></i><span class="l">${b.l}</span></div>`).join("")}</div>
      </section>
      <section class="panel"><h2>How fast it sells</h2>
        <div class="grid2">
          <div><span class="muted">Days to sell</span><span class="big">${daysToSell ?? "–"}</span><span class="muted">last 90 days${recent.length ? `, ${recent.length} sold` : ""}</span></div>
          <div><span class="muted">Days to get on sale</span><span class="big">${avgPrep ?? "–"}</span><span class="muted">buying to advertised</span></div>
          <div><span class="muted">Stock turn</span><span class="big">${turn ? turn + "×" : "–"}</span><span class="muted">a year (aim for 8×+)</span></div>
          <div><span class="muted">Return on cash</span><span class="big">${roi.length ? Math.round(roi.reduce((a, b) => a + b, 0) / roi.length) + "%" : "–"}</span><span class="muted">a year, profit vs cost and speed</span></div>
        </div></section>
    </div></div>
    <section class="panel tight"><div class="phead"><h2>All stock</h2><span class="muted">oldest first</span></div>
      <div class="chips" role="group" aria-label="Filter" style="padding:0 16px 12px">${chips.map(([k, l, n]) => `<button aria-pressed="${k === f}" data-f="${k}">${l} <span class="muted">${n}</span></button>`).join("")}</div>
      <div class="list slist">${rowsSrc.length ? rowsSrc.map(row).join("") : `<div class="empty">No cars here.</div>`}</div>
    </section>
    <p class="muted">Price to market: <span class="p2m ok">92–105%</span> about right, <span class="p2m amber">under 92%</span> could ask more, <span class="p2m red">over 105%</span> dearer than most. Days in stock: <span class="age ok">under 21</span> <span class="age amber">21–44</span> <span class="age red">45+</span>. Price rules: <a href="#admin/pricing">Admin > Pricing rules</a>.</p>`,
    mount() {
      $$("[data-f]").forEach(b => b.onclick = () => location.hash = `#cars/${b.dataset.f}`);
      const b = $("#applyall"); if (b) b.onclick = async () => { b.disabled = true; b.textContent = "Applying…"; await runLadder({ force: true }); render(); };
    },
  };
}

// Car page tabs: every section is a tab with one job. The tab is kept in the address, so saving keeps you where you were.
function mountCarTabs(c, tab) {
  const show = k => {
    $$("[data-tab]").forEach(el => { el.hidden = el.dataset.tab !== k; }); $$("details.acc").forEach(d => { d.open = true; });
    $$("[data-tab-btn]").forEach(b => b.setAttribute("aria-selected", b.dataset.tabBtn === k));
    const h = `#car/${c.id}${k === "overview" ? "" : "/" + k}`; if (location.hash !== h) history.replaceState(null, "", h);
  };
  show(CAR_TABS.some(t => t[0] === tab) ? tab : "overview");
  $$("details.acc").forEach(d => d.addEventListener("toggle", () => { if (!d.open) d.open = true; }));
  $$("[data-tab-btn]").forEach(b => b.onclick = () => { show(b.dataset.tabBtn); const top = document.querySelector(".ctabs"); if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView(); });
  // links to another tab of the same car switch tabs in place
  $$(`a[href^="#car/${c.id}/"]`).forEach(a => a.onclick = e => { const k = a.getAttribute("href").split("/")[2]; if (CAR_TABS.some(t => t[0] === k)) { e.preventDefault(); show(k); window.scrollTo(0, 0); } });
}

/* ---------------- Automatic market check (eBay Browse API via the market-comps function) ---------------- */
// Hand-entered similar cars are kept; ones found automatically are replaced with fresh ones each time.
async function fetchMarket(c, { quiet = false } = {}) {
  if (S.mode !== "github") throw new Error("The automatic market check works when the Desk is opened from motorwisehereford.co.uk/desk");
  const r = await S.store.invoke("market-comps", { make: c.make, model: c.model, year: c.year, mileage: c.mileage, fuel: c.fuel, gearbox: c.gearbox });
  const cur = await S.store.get("cars", c.id);
  const manual = (cur.comps || []).filter(x => !x.auto);
  const found = (r.comps || []).map(x => ({ ...x, at: todayISO() }));
  await S.store.update("cars", c.id, { comps: [...manual, ...found], comps_at: todayISO(), market_auto_at: todayISO(), market_auto_count: found.length });
  try { localStorage.removeItem("mw-market-off"); localStorage.setItem("mw-market-ok", todayISO()); } catch { }
  if (!quiet) await audit("market_checked", { car_id: c.id, found: found.length });
  return found.length;
}
// Once a day, refresh the market for up to 6 cars whose check is over a week old, then apply price drops.
async function refreshMarket() {
  const key = "mw-market-" + todayISO();
  try { if (localStorage.getItem(key) || localStorage.getItem("mw-market-off")) return 0; localStorage.setItem(key, "1"); } catch { }
  const carsL = (await S.store.list("cars")).filter(c => ["available", "preparing"].includes(c.status) && !c.sample && c.make && c.model && (!c.market_auto_at || daysSince(c.market_auto_at) >= 7)).slice(0, 6);
  let n = 0;
  for (const c of carsL) {
    try { await fetchMarket(c, { quiet: true }); n++; }
    catch (e) { if (/switched on|access|sign-in failed/i.test(e.message)) { try { localStorage.setItem("mw-market-off", e.message); } catch { } } console.warn(e); break; }
  }
  return n;
}

/* ---------------- Signed documents archive ---------------- */
// Every sale's paperwork in one place: what was issued, what the customer signed, and the proof.
// Files live in the private books repo, where every change is kept in its history, so nothing is ever overwritten.
async function documentsScreen() {
  const [hos, issues, esL, custs, carsL] = await Promise.all(["handovers", "issues", "esign", "customers", "cars"].map(t => S.store.list(t)));
  const rows = hos.filter(h => h.issue_id || esL.some(e => e.handover_id === h.id)).map(h => {
    const issue = issues.find(i => i.id === h.issue_id) || null;
    const es = esL.filter(e => e.handover_id === h.id && e.status !== "cancelled").sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))[0] || null;
    const cu = custs.find(c => c.id === h.customer_id) || {}, car = carsL.find(c => c.id === h.car_id) || {};
    const cs = h.signatures?.customer;
    const state = cs ? (cs.method === "esign" ? ["sent", "Signed online"] : ["sent", "Signed in person"]) : es?.status === "pending" ? ["prepared", "Waiting to sign"] : ["failed", "Not signed"];
    return { h, issue, es, cu, car, cs, state, date: issue?.issued_at || es?.created_at || h.created_at || "" };
  }).sort((a, b) => b.date.localeCompare(a.date));
  const counts = { signed: rows.filter(r => r.cs).length, waiting: rows.filter(r => !r.cs && r.es?.status === "pending").length, unsigned: rows.filter(r => !r.cs && r.es?.status !== "pending").length };
  return {
    title: "Signed documents", back: "#customers",
    html: `
    <div class="kpis">
      <div class="kpi"><span class="k">Sales on file</span><span class="v">${rows.length}</span><span class="muted">every pack issued or sent to sign</span></div>
      <div class="kpi"><span class="k">Signed</span><span class="v">${counts.signed}</span><span class="muted">in person or online</span></div>
      <div class="kpi ${counts.waiting ? "warn" : ""}"><span class="k">Waiting to sign</span><span class="v">${counts.waiting}</span><span class="muted">link sent, not signed yet</span></div>
      <div class="kpi ${counts.unsigned ? "warn" : ""}"><span class="k">Not signed</span><span class="v">${counts.unsigned}</span><span class="muted">${counts.unsigned ? "chase these" : "none"}</span></div>
    </div>
    <input class="i" id="dsearch" type="search" placeholder="Search name, registration or order number" aria-label="Search documents">
    <section class="panel tight"><div class="list" id="dlist">${rows.length ? rows.map(r => `<div class="drow" data-q="${esc([r.cu.name, r.car.reg, (r.car.reg || "").replace(/ /g, ""), r.issue?.number || r.h.invoice_number, carTitle(r.car)].join(" ").toLowerCase())}">
      <div class="grow"><div class="t">${esc(r.cu.name || "Customer")} · ${esc(r.issue?.number || r.h.invoice_number || "No order number")}</div>
        <div class="s"><span class="plate sm">${esc(r.car.reg || "")}</span> ${esc(carTitle(r.car))} · ${fmtDate(r.date)}${r.cs ? ` · signed ${fmtDate(r.cs.at)}` : ""}</div>
        <div class="dbtns">
          ${r.h.signed_pack ? `<button class="btn sm primary" data-file="${esc(r.h.signed_pack.path)}" data-name="${esc(r.h.signed_pack.name)}">Signed copy</button>` : ""}
          ${r.issue?.files?.[0] ? `<button class="btn sm" data-file="${esc(r.issue.files[0].path)}" data-name="${esc(r.issue.files[0].name)}">Pack as issued</button>` : ""}
          ${r.es?.pdf_path ? `<button class="btn sm" data-file="${esc(r.es.pdf_path)}" data-name="${esc((r.es.order_no || "order") + "-as-sent-to-sign.pdf")}">As sent to sign</button>` : ""}
          ${r.cs || r.es ? `<button class="btn sm" data-proof="${r.h.id}">Proof</button>` : ""}
          <a class="btn sm" href="#handover/${r.h.id}">Open sale</a>
        </div></div><span class="tag ${r.state[0]}">${r.state[1]}</span></div>`).join("") : `<div class="empty">No sale paperwork yet.</div>`}</div></section>
    <p class="muted">Stored in your private records (GitHub), which keep every version of every file, so a signed document can't be quietly changed or lost. Signed copies are also emailed to the customer automatically. Download a full backup in Admin > Reports, exports and backups.</p>`,
    mount() {
      $("#dsearch").oninput = e => { const q = e.target.value.trim().toLowerCase(); $$("#dlist .drow").forEach(r => r.hidden = q && !r.dataset.q.includes(q)); };
      $$("[data-file]").forEach(b => b.onclick = async () => { b.disabled = true; try { const blob = await S.store.fileBlob(b.dataset.file); if (!blob) throw new Error("File not found in your records"); await saveOrShare(new File([blob], b.dataset.name, { type: "application/pdf" }), b.dataset.name); } catch (e) { toast(e.message, true); } b.disabled = false; });
      $$("[data-proof]").forEach(b => b.onclick = () => {
        const r = rows.find(x => x.h.id === b.dataset.proof); const s = r.cs || {}, e = r.es || {};
        const line = (k, v) => v ? `<div class="l"><span>${k}</span><span>${esc(v)}</span></div>` : "";
        sheet(`<h2>Proof of signing</h2><p class="muted">${esc(r.cu.name || "")} · ${esc(r.issue?.number || r.h.invoice_number || "")} · ${esc(r.car.reg || "")}</p>
          <div class="calc proof">${line("How", s.method === "esign" ? "Online e-signature" : s.at ? `In person${s.device ? " on " + s.device : ""}` : "Not signed yet")}${line("Name", s.name || e.signed_name)}${line("Signed", s.at ? fmtDT(s.at) : "")}${line("Sent to sign", e.created_at ? fmtDT(e.created_at) : "")}${line("Link expires", !s.at && e.expires_at ? fmtDT(e.expires_at) : "")}${line("IP address", s.ip || e.ip)}${line("Device", e.user_agent)}${line("Document version", s.doc_version || e.doc_version)}${line("Fingerprint of what they signed", e.pdf_sha256)}${line("Fingerprint of signature", e.sig_sha256)}${line("Signed copy fingerprint", r.h.signed_pack?.hash)}${line("Signed copy emailed", r.h.signed_pack?.emailed_at ? `${fmtDT(r.h.signed_pack.emailed_at)} to ${r.h.signed_pack.emailed_to || ""}` : "")}</div>
          <button class="btn block" data-close>Close</button>`);
      });
    },
  };
}

/* ---------------- MOT check for every car (DVLA + DVSA via vehicle-lookup) ---------------- */
// Refreshes MOT expiry, MOT history, advisories and safety recalls for every car in stock.
// Runs once a day by itself for cars not checked in the last 7 days; Admin has a button to check them all now.
async function refreshMot({ force = false, progress = () => { } } = {}) {
  if (S.mode !== "github") throw new Error("The MOT check works when the Desk is opened from motorwisehereford.co.uk/desk");
  const key = "mw-mot-" + todayISO();
  if (!force) { try { if (localStorage.getItem(key)) return { checked: 0 }; localStorage.setItem(key, "1"); } catch { } }
  const carsL = (await S.store.list("cars")).filter(c => !OUT.includes(c.status) && !c.sample && c.reg && (force || !c.mot_checked_at || daysSince(c.mot_checked_at) >= 7));
  let checked = 0, changed = [], recalls = [];
  for (const c of carsL) {
    progress(`Checking MOT ${checked + 1} of ${carsL.length}: ${c.reg}`);
    let d;
    try { d = await S.store.invoke("vehicle-lookup", { reg: c.reg.replace(/ /g, "") }); }
    catch (e) { if (/switched on|Sign in/i.test(e.message)) throw e; console.warn(c.reg, e); continue; }
    const patch = { mot_checked_at: todayISO(), recall: d.recall || null };
    if (d.motExpiry) patch.mot_expiry = d.motExpiry;
    if (d.motSummary) patch.mot_notes = d.motSummary;
    if (d.motTests && d.motTests.length) { patch.mot_history = d.motTests; const ms = d.motTests.filter(t => t.mileage).sort((a, b) => a.date.localeCompare(b.date)).map(t => t.mileage); patch.mileage_checked = ms.length > 1 && ms.every((m, i) => !i || m >= ms[i - 1]); }
    const moved = patch.mot_expiry && patch.mot_expiry !== c.mot_expiry;
    if (moved && c.published) patch.web_dirty = true;
    await S.store.update("cars", c.id, patch);
    if (moved) { changed.push(c); await audit("mot_updated", { car_id: c.id, from: c.mot_expiry || null, to: patch.mot_expiry }); }
    if (d.recall === "Yes" && c.recall !== "Yes") recalls.push(c);
    checked++;
  }
  // Put new MOT dates on the website
  for (const c of changed) { try { await pushPrice(c.id); } catch (e) { console.warn("website", e); } }
  if (changed.length || recalls.length) toast(`MOTs checked: ${changed.length ? `${changed.length} new MOT date${changed.length > 1 ? "s" : ""}` : "no changes"}${recalls.length ? `, ${recalls.length} safety recall${recalls.length > 1 ? "s" : ""} found` : ""}`);
  return { checked, changed: changed.length, recalls: recalls.length };
}
