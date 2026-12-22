// Website publishing: turns a Desk car into a listing on motorwisehereford.co.uk.
// The listing lives in the website repo as data/stock.json + images/stock/<reg>/<photo>.jpg.
// One commit per publish; Netlify puts it live about 30 seconds later.
import { resizeImage } from "./ui.js";
import { wasPrice } from "./pricing.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const longDate = iso => { if (!iso) return null; const d = new Date(iso + "T12:00"); return isNaN(d) ? null : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const lines = t => String(t || "").split(/\r?\n|;/).map(x => x.replace(/^[-•*\s]+/, "").trim()).filter(Boolean);
const slugReg = reg => String(reg || "").replace(/\s+/g, "").toLowerCase() || "car";
const plateAge = reg => { const m = String(reg || "").replace(/\s/g, "").toUpperCase().match(/^[A-Z]{2}(\d{2})[A-Z]{3}$/); return m ? m[1] : null; };
const regText = c => { const a = plateAge(c.reg); return c.year ? `${c.year}${a ? ` (${a})` : ""}` : (a ? `(${a})` : ""); };
const num = v => (v === "" || v == null || isNaN(Number(v))) ? null : Number(v);

// A plain, honest write-up built only from what's recorded: the DVLA and MOT details, keys, equipment and known faults.
const MONTH = d => d ? new Date(d + (String(d).length === 7 ? "-15" : "")).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "";
const list = a => a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a.slice(-1)[0] : a[0] || "";
export function writeUp(c, opts = {}) {
  const title = [c.year, c.make, c.model].filter(Boolean).join(" ");
  const bits = [];
  const cc = num(c.engine_cc); const eng = c.engine || (cc ? `${(cc / 1000).toFixed(1)}${c.fuel ? " " + c.fuel.toLowerCase() : ""}` : (c.fuel || "").toLowerCase());
  const spec = [c.variant, c.colour ? `in ${c.colour.toLowerCase()}` : ""].filter(Boolean).join(" ");
  bits.push(`A ${title}${spec ? " " + spec : ""}${eng || c.gearbox ? `, ${[eng, c.gearbox ? c.gearbox.toLowerCase() : ""].filter(Boolean).join(" ")}` : ""}.`);
  const miles = num(c.mileage) != null ? `${c.mileage_approx ? "about " : ""}${Number(c.mileage).toLocaleString("en-GB")} miles` : "";
  const reg = c.first_registered ? `first registered in ${MONTH(c.first_registered)}` : "";
  if (miles || reg) bits.push(`${reg ? reg[0].toUpperCase() + reg.slice(1) : "It has "}${reg && miles ? ", with " : ""}${miles}${c.mileage_checked ? ", and the mileage matches its MOT history" : ""}.`);
  const k = num(c.keys); if (k) bits.push(k >= 2 ? `It comes with ${k} keys.` : "It comes with 1 key.");
  const mot = [];
  if (c.mot_expiry) mot.push(`MOT until ${longDate(c.mot_expiry)}`);
  const tests = Array.isArray(c.mot_history) ? c.mot_history : [];
  const lastPass = tests.filter(t => /pass/i.test(t.result || "")).sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
  if (lastPass) { const adv = (lastPass.advisories || (lastPass.defects || []).filter(x => /ADVISORY|MINOR/.test(x.type || ""))).length; mot.push(`last passed ${longDate(lastPass.date)} ${adv ? `with ${adv} advisor${adv === 1 ? "y" : "ies"} (listed below)` : "with no advisories"}`); }
  if (mot.length) bits.push(mot.join(", ").replace(/^./, x => x.toUpperCase()) + ".");
  if (c.service_history) bits.push(`Service history: ${String(c.service_history).replace(/\.$/, "").toLowerCase()}.`);
  const eq = lines(c.equipment).map(x => x.toLowerCase());
  if (eq.length) bits.push(`Features include ${list(eq.slice(0, 8))}.`);
  const f = lines(c.known_faults);
  bits.push(f.length ? `We've listed ${f.length === 1 ? "the one fault" : `all ${f.length} faults`} we know about below${f.length ? ", with photos where there's damage" : ""}, so there are no surprises.` : "Come and have a look, or ask us anything you'd like checked first.");
  const inc = lines(opts.includes);
  if (inc.length) bits.push(`The price is the price, no haggling, and it includes ${list(inc.map(x => x.replace(/\.$/, "").replace(/^./, m => /^[A-Z]{2}/.test(x) ? m : m.toLowerCase())))}.`);
  bits.push("Viewings by appointment on Mortimer Road Trading Centre, Hereford.");
  return bits.join(" ");
}

export function siteEntry(c, photoPaths, photoKinds = []) {
  const status = c.status === "reserved" ? "reserved" : c.status === "sold" ? "sold" : "available";
  const e = {
    id: c.stock_id, status, plate: c.reg || undefined, make: c.make, model: c.model, trim: c.variant || "",
    year: num(c.year), reg: regText(c), price: num(c.asking_price), ...(() => { const w = c.status !== "sold" ? wasPrice(c) : null; return w ? { was: w.was, reduced: w.since } : {}; })(), mileage: num(c.mileage), mileageApprox: !!c.mileage_approx,
    fuel: c.fuel || undefined, trans: c.gearbox || undefined, engine: c.engine || undefined, engineCc: num(c.engine_cc) || undefined,
    colour: c.colour || undefined, body: c.body || undefined, doors: num(c.doors) || undefined, keys: num(c.keys) || undefined,
    motFull: longDate(c.mot_expiry) || undefined, motNotes: c.mot_notes || undefined,
    desc: c.description || writeUp(c), equip: lines(c.equipment), issues: lines(c.known_faults),
    photos: photoPaths.map(p => "/" + p), photoKinds: photoKinds.some(Boolean) ? photoKinds : undefined, featured: !!c.web_featured, valetPreview: !!c.valet_preview || undefined,
    added: (c.published_at || new Date().toISOString()).slice(0, 10),
  };
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  return e;
}

export function nextStockId(siteCars, deskCars) {
  const n = [...siteCars.map(c => c.id), ...deskCars.map(c => c.stock_id)].map(id => Number(String(id || "").replace(/\D/g, ""))).filter(Boolean);
  return "MW" + String((n.length ? Math.max(...n) : 0) + 1).padStart(3, "0");
}

// Publish or update. Returns the patch to save on the car.
export async function publishCar(store, c, photos, deskCars, { remove = false } = {}) {
  const stock = await store.readSiteStock();
  const cars = stock.cars || [];
  const stockId = c.stock_id || nextStockId(cars, deskCars);
  const folder = `images/stock/${slugReg(c.reg)}`;
  const files = {}; const paths = []; const kinds = []; const photoPatch = [];
  if (!remove) for (const p of photos) {
    let path = p.web_path;
    if (!path) {
      const blob = await store.fileBlob(p.listing_path); if (!blob) continue;
      path = `${folder}/${p.id.slice(0, 12)}.jpg`; files[path] = blob; photoPatch.push([p.id, path]);
    }
    paths.push(path); kinds.push(p.slot || "");
  }
  // Finished studio photos already on the website win over the Desk's own photos, so updating a car never swaps them back.
  const prev = cars.find(x => x.id === stockId);
  if (!remove && prev && (prev.photoKinds || []).some(k => k === "studio")) {
    paths.length = 0; kinds.length = 0;
    (prev.photos || []).forEach((ph, i) => { if ((prev.photoKinds || [])[i] === "studio") { paths.push(ph.replace(/^\//, "")); kinds.push("studio"); } });
  }
  // Taking a car off the website keeps its photo files, so putting it back on later still shows them.
  if (!remove) for (const old of c.web_paths || []) if (!paths.includes(old)) files[old] = null;
  const others = cars.filter(x => x.id !== stockId);
  let entry = remove ? null : siteEntry({ ...c, stock_id: stockId }, paths, kinds);
  // Keep a was-price set on the website by hand, as long as the price hasn't changed since.
  const old = cars.find(x => x.id === stockId);
  if (entry && !entry.was && old && old.was && old.price === entry.price && old.was > entry.price && entry.status !== "sold") { entry.was = old.was; if (old.reduced) entry.reduced = old.reduced; }
  const next = remove ? others : [entry, ...others];
  files["data/stock.json"] = JSON.stringify({ cars: next }, null, 2) + "\n";
  await store.commitSite(files, `Stock: ${remove ? "remove" : c.stock_id ? "update" : "publish"} ${c.reg || stockId}`);
  return { stockId, paths: remove ? [] : paths, photoPatch };
}

// Bring the cars already on the website into the Desk (first run).
export async function importFromSite(store, siteUrl, progress = () => { }, { skipIds = [] } = {}) {
  const stock = await store.readSiteStock(); const made = [];
  const todo = (stock.cars || []).filter(e => !skipIds.includes(e.id));
  const inv = { Manual: "Manual", Automatic: "Automatic" };
  for (const [ci, e] of todo.entries()) {
    const motIso = e.motFull ? (() => { const d = new Date(e.motFull + " 12:00"); return isNaN(d) ? null : d.toISOString().slice(0, 10); })() : null;
    const car = await store.insert("cars", {
      reg: e.plate || "", make: e.make, model: e.model, variant: e.trim || "", year: e.year, colour: e.colour || "", fuel: e.fuel || "", gearbox: inv[e.trans] || e.trans || "",
      mileage: e.mileage, mileage_approx: !!e.mileageApprox, mot_expiry: motIso, mot_notes: e.motNotes || "", asking_price: e.price, engine: e.engine || "", engine_cc: e.engineCc || null,
      body: e.body || "", doors: e.doors || null, equipment: (e.equip || []).join("\n"), known_faults: (e.issues || []).join("\n"), description: e.desc || "",
      status: e.status === "sold" ? "sold" : e.status === "reserved" ? "reserved" : "available", stock_id: e.id, published: true, published_at: (e.added || "") + "T12:00:00Z",
      web_paths: (e.photos || []).map(p => p.replace(/^\//, "")), web_featured: !!e.featured, valet_preview: !!e.valetPreview, keys: 1, purchase_date: e.added || null,
    });
    for (const [i, src] of (e.photos || []).entries()) {
      progress(`Copying photos for ${e.make} ${e.model} (${i + 1} of ${e.photos.length})`);
      const r = await fetch(src).catch(() => null) || await fetch(siteUrl.replace(/\/$/, "") + src).catch(() => null); if (!r || !r.ok) continue;
      const blob = await r.blob(); const pid = crypto.randomUUID(); const base = `cars/${car.id}/${pid}`;
      const thumb = await resizeImage(blob, 480, 0.75);
      await store.putFile(`${base}/listing.jpg`, blob); await store.putFile(`${base}/thumb.jpg`, thumb);
      await store.insert("photos", { id: pid, car_id: car.id, slot: i === 0 ? "exterior" : "other", order: i, original_path: `${base}/listing.jpg`, listing_path: `${base}/listing.jpg`, thumb_path: `${base}/thumb.jpg`, web_path: src.replace(/^\//, "") });
    }
    made.push(car); progress(`Imported ${ci + 1} of ${todo.length} cars`);
  }
  return made;
}
