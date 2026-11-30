// Online e-signature for Motorwise Desk. No keys to set up: signing requests live in this site's own
// Netlify Blobs store. Staff (anyone who can open the private books repo) create and collect them from
// the Desk; customers can only open and sign the one request their link points to.
//   GET  ?ping=1                              -> { ok: true }
//   GET  ?r=<id>&t=<token>[&pdf=1]            -> what the customer is signing (+ the PDF)
//   POST { r, t, name, signature, agree }     -> customer signs
//   POST { action: "create" | "status" | "cancel", ... } with "Authorization: Bearer <GitHub token>" -> staff only
import { getStore } from "@netlify/blobs";
import { createHash, timingSafeEqual } from "node:crypto";
const env = k => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
const store = () => getStore({ name: "esign", consistency: "strong" });
const same = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && x.length > 0 && timingSafeEqual(x, y); };
const okId = id => /^[A-Za-z0-9-]{8,64}$/.test(String(id || ""));
const PUB = ["id", "status", "customer_name", "car_title", "reg", "order_no", "total", "balance", "delivery", "signed_at", "signed_name"];
const pub = rec => Object.fromEntries(PUB.map(k => [k, rec[k] ?? null]));

async function staff(req) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!token) return null;
  const h = { Authorization: `Bearer ${token}`, "User-Agent": "motorwise-desk" };
  const u = await fetch("https://api.github.com/user", { headers: h }); if (!u.ok) return null;
  const me = await u.json();
  const b = await fetch(`https://api.github.com/repos/${env("DESK_BOOKS_REPO") || "Jay3262/motorwise-books"}`, { headers: h });
  return b.ok ? me.login : null;
}
async function load(r, t) {
  if (!okId(r)) return { err: json(404, { error: "This signing link isn't valid. Please ask Motorwise Hereford to send a new one." }) };
  const rec = await store().get(`rec/${r}`, { type: "json" });
  if (!rec || !same(rec.token, t)) return { err: json(404, { error: "This signing link isn't valid. Please ask Motorwise Hereford to send a new one." }) };
  if (rec.status === "cancelled") return { err: json(410, { error: "This signing request has been cancelled. Please contact Motorwise Hereford." }) };
  if (rec.status !== "signed" && rec.expires_at && Date.parse(rec.expires_at) < Date.now()) return { err: json(410, { error: "This signing link has expired. Please ask Motorwise Hereford to send a new one." }) };
  return { rec };
}

export default async (req) => {
  try {
    if (req.method === "GET") {
      const u = new URL(req.url);
      if (u.searchParams.get("ping")) return json(200, { ok: true });
      const { rec, err } = await load(u.searchParams.get("r"), u.searchParams.get("t")); if (err) return err;
      let pdf = null;
      if (u.searchParams.get("pdf") === "1") { const buf = await store().get(`pdf/${rec.id}`, { type: "arrayBuffer" }); if (buf) pdf = Buffer.from(buf).toString("base64"); }
      return json(200, { ...pub(rec), pdf });
    }
    if (req.method !== "POST") return json(405, { error: "Not allowed" });
    const body = await req.json().catch(() => ({}));

    if (body.action) {
      const who = await staff(req); if (!who) return json(401, { error: "Sign in to the Desk again." });
      const s = store();
      if (body.action === "create") {
        const rec = body.rec || {};
        if (!okId(rec.id) || !/^[a-f0-9]{32,64}$/.test(String(rec.token || ""))) return json(400, { error: "Bad request" });
        const old = await s.get(`rec/${rec.id}`, { type: "json" });
        if (old && old.status === "signed") return json(200, { ok: true, status: "signed" });
        if (body.pdf) await s.set(`pdf/${rec.id}`, Buffer.from(String(body.pdf), "base64"));
        await s.setJSON(`rec/${rec.id}`, { ...Object.fromEntries(["id", "token", "customer_name", "car_title", "reg", "order_no", "total", "balance", "delivery", "expires_at", "pdf_sha256", "doc_version"].map(k => [k, rec[k] ?? null])), status: "pending", created_by: who, created_at: new Date().toISOString() });
        return json(200, { ok: true });
      }
      if (body.action === "status") {
        const out = [];
        for (const id of (body.ids || []).filter(okId).slice(0, 50)) {
          const rec = await s.get(`rec/${id}`, { type: "json" }); if (!rec) { out.push({ id, missing: true }); continue; }
          const row = { id, status: rec.status, signed_at: rec.signed_at, signed_name: rec.signed_name, ip: rec.ip, user_agent: rec.user_agent, sig_sha256: rec.sig_sha256 };
          if (rec.status === "signed") { const png = await s.get(`sig/${id}`, { type: "arrayBuffer" }); if (png) row.signature = Buffer.from(png).toString("base64"); }
          out.push(row);
        }
        return json(200, { items: out });
      }
      if (body.action === "cancel") {
        if (!okId(body.id)) return json(400, { error: "Bad request" });
        const rec = await s.get(`rec/${body.id}`, { type: "json" });
        if (rec && rec.status !== "signed") await s.setJSON(`rec/${body.id}`, { ...rec, status: "cancelled", cancelled_by: who, cancelled_at: new Date().toISOString() });
        return json(200, { ok: true });
      }
      return json(400, { error: "Unknown action" });
    }

    // customer signs
    const name = String(body.name || "").trim().replace(/\s+/g, " ").slice(0, 80);
    const sig = String(body.signature || "");
    if (!body.agree) return json(400, { error: "Please tick both boxes to confirm." });
    if (name.length < 3) return json(400, { error: "Please type your full name." });
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]{200,400000}$/.test(sig)) return json(400, { error: "Please sign in the box." });
    const { rec, err } = await load(body.r, body.t); if (err) return err;
    if (rec.status === "signed") return json(200, pub(rec));
    const png = Buffer.from(sig.split(",")[1], "base64");
    await store().set(`sig/${rec.id}`, png);
    const done = { ...rec, status: "signed", signed_at: new Date().toISOString(), signed_name: name, ip: req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "", user_agent: (req.headers.get("user-agent") || "").slice(0, 300), sig_sha256: createHash("sha256").update(png).digest("hex") };
    await store().setJSON(`rec/${rec.id}`, done);
    return json(200, pub(done));
  } catch (e) { console.error(e); return json(502, { error: "Something went wrong. Please try again, or call Motorwise Hereford on 07424 947219." }); }
};
