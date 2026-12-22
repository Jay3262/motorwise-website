// Sends customer emails from enquiries@motorwisehereford.co.uk through Resend.
// Staff only: the Desk passes the signed-in person's GitHub token, checked against the private books repo.
// Netlify environment variable: RESEND_API_KEY (from resend.com, with motorwisehereford.co.uk verified there).
//   GET  ?status=1  -> { configured }
//   POST { kind: "esign" | "pack" | "test", to, name, ... }
const env = k => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
const FROM = () => env("EMAIL_FROM") || "Motorwise Hereford <enquiries@motorwisehereford.co.uk>";
const REPLY = () => env("EMAIL_REPLY_TO") || "enquiries@motorwisehereford.co.uk";
const PHONE = "07424 947219";
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const okEmail = e => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(e || ""));

async function staff(req) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!token) return null;
  const h = { Authorization: `Bearer ${token}`, "User-Agent": "motorwise-desk" };
  const u = await fetch("https://api.github.com/user", { headers: h }); if (!u.ok) return null;
  const me = await u.json();
  const b = await fetch(`https://api.github.com/repos/${env("DESK_BOOKS_REPO") || "Jay3262/motorwise-books"}`, { headers: h });
  return b.ok ? me.login : null;
}
const firstName = n => String(n || "").replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?\s+/i, "").split(" ")[0] || "there";
function shell(title, inner) {
  return `<!doctype html><html><body style="margin:0;background:#F3F6F8;font-family:Arial,Helvetica,sans-serif;color:#17222F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F6F8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #D5DDE4">
<tr><td style="background:#101F32;padding:18px 24px;color:#ffffff;font-size:18px;font-weight:bold">Motorwise Hereford<div style="font-size:12px;font-weight:normal;color:#A9E6D8;margin-top:2px">Mortimer Road Trading Centre, Hereford HR4 9SP · ${PHONE}</div></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">${inner}</td></tr>
<tr><td style="padding:14px 24px;background:#F3F6F8;font-size:12px;color:#5B6675">Motorwise Hereford · Mortimer Road Trading Centre, Hereford HR4 9SP · ${PHONE} · enquiries@motorwisehereford.co.uk</td></tr>
</table></td></tr></table></body></html>`;
}
const button = (href, label) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0"><tr><td style="background:#087C70;border-radius:8px"><a href="${esc(href)}" style="display:inline-block;padding:14px 24px;color:#ffffff;font-weight:bold;text-decoration:none;font-size:16px">${label}</a></td></tr></table>`;

function build(b) {
  const hi = `<p style="margin:0 0 14px">Hi ${esc(firstName(b.name))},</p>`;
  const sign = `<p style="margin:18px 0 0">Kind regards,<br><b>The Motorwise team</b></p>`;
  if (b.kind === "test" && b.sample === "esign") b = { ...b, kind: "esign", name: "Sample Customer", link: "https://motorwisehereford.co.uk/sign/?sample=1", order_no: "SAMPLE", car: "Renault Megane", reg: "SAMPLE", balance: 895 };
  if (b.kind === "esign") {
    if (!/^https:\/\/motorwisehereford\.co\.uk\/sign\/\?/.test(String(b.link || ""))) throw new Error("Bad signing link");
    return { subject: `Your documents to sign: ${b.order_no} (${b.car})`, html: shell("Sign", `${hi}
<p style="margin:0 0 12px">Thank you for choosing the <b>${esc(b.car)}</b> (${esc(b.reg)}). Your order form and terms of sale are ready.</p>
<p style="margin:0 0 4px">Please read them and sign online by tapping the button below. It takes about two minutes on your phone, and there's nothing to print or send back. A copy is attached for your records.</p>
${button(b.link, "Review and sign")}
<p style="margin:0 0 12px;font-size:13px;color:#5B6675">Order ${esc(b.order_no)}${b.balance > 0 ? ` · balance due £${Number(b.balance).toLocaleString("en-GB", { minimumFractionDigits: 2 })}` : ""}. This link is personal to you, so please don't forward it.</p>
<p style="margin:0">Any questions, just reply to this email or call us on ${PHONE}.</p>${sign}`),
      text: `Hi ${firstName(b.name)},\n\nYour order form and terms of sale for the ${b.car} (${b.reg}) are ready. Please read and sign them here:\n${b.link}\n\nOrder ${b.order_no}. Any questions, reply to this email or call ${PHONE}.\n\nThe Motorwise team` };
  }
  if (b.kind === "pack") {
    return { subject: `Your documents: ${b.order_no} (${b.car})`, html: shell("Pack", `${hi}
<p style="margin:0 0 12px">Thank you for buying your <b>${esc(b.car)}</b> (${esc(b.reg)}) from us. Your documents are attached: a welcome letter, your ${b.signed ? "signed " : ""}order form and our terms of sale.</p>
<p style="margin:0 0 12px"><b>Remember to tax the car before you drive it.</b> Tax doesn't pass to a new keeper. Use the reference on your green new keeper slip at gov.uk/vehicle-tax.</p>
<p style="margin:0">If anything isn't right, reply to this email or call ${PHONE}.</p>${sign}`),
      text: `Hi ${firstName(b.name)},\n\nThank you for buying your ${b.car} (${b.reg}). Your documents are attached.\n\nRemember to tax the car before you drive it: gov.uk/vehicle-tax\n\nThe Motorwise team` };
  }
  if (b.kind === "test") return { subject: "Test email from the Motorwise Desk", html: shell("Test", `<p>This is a test from the Motorwise Desk. If you can read this, emails to customers will come from enquiries@motorwisehereford.co.uk.</p>`), text: "Test from the Motorwise Desk." };
  throw new Error("Unknown email type");
}

export default async (req) => {
  try {
    const key = env("RESEND_API_KEY");
    if (req.method === "GET") return json(200, { configured: !!key });
    if (req.method !== "POST") return json(405, { error: "Not allowed" });
    if (!(await staff(req))) return json(401, { error: "Sign in to the Desk again." });
    if (!key) return json(503, { error: "Email sending isn't switched on yet (Resend key missing in Netlify)." });
    const b = await req.json().catch(() => ({}));
    const to = b.kind === "test" ? REPLY() : b.to;
    if (!okEmail(to)) return json(400, { error: "That email address doesn't look right." });
    const m = build(b);
    const attachments = (b.attachments || []).slice(0, 6).filter(a => /\.pdf$/i.test(a.filename || "") && typeof a.content === "string").map(a => ({ filename: a.filename.replace(/[^\w.\- ]/g, ""), content: a.content }));
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM(), to: [to], reply_to: REPLY(), bcc: b.kind === "test" ? undefined : [REPLY()], subject: m.subject, html: m.html, text: m.text, attachments: attachments.length ? attachments : undefined }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return json(502, { error: j.message || `Email service error ${r.status}` });
    return json(200, { ok: true, id: j.id, to });
  } catch (e) { console.error(e); return json(400, { error: e.message || "Couldn't send the email" }); }
};
