// Supabase Edge Function: sends Web Push notifications to the team's iPhones.
// Triggered by: (1) a Database Webhook on INSERT into "leads", and
//               (2) a scheduled call (every 15 min) to check follow-ups and viewings due.
// Notification text never contains customer names or contact details (lock-screen privacy).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
webpush.setVapidDetails("mailto:" + (Deno.env.get("VAPID_CONTACT") ?? "enquiries@motorwisehereford.co.uk"),
  Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);

async function sendTo(emails: string[] | null, title: string, body: string, url = "./#today") {
  const { data } = await sb.from("push_subscriptions").select("id,data");
  for (const r of data ?? []) {
    const email = r.data?.user_email;
    if (emails && !emails.includes(email)) continue;
    try { await webpush.sendNotification(r.data.subscription, JSON.stringify({ title, body, url })); }
    catch (e) { if ((e as any).statusCode === 410) await sb.from("push_subscriptions").delete().eq("id", r.id); }
  }
}

Deno.serve(async (req) => {
  const payload = await req.json().catch(() => ({}));
  if (payload.type === "INSERT" && payload.table === "leads") {
    const lead = payload.record?.data ?? {};
    if (!lead.assigned_to) await sendTo(null, "New enquiry", "A new enquiry needs someone to pick it up.", "./#leads");
    else await sendTo([lead.assigned_to], "New enquiry assigned to you", "Open Motorwise Desk to reply.", "./#leads");
    return new Response("ok");
  }
  if (payload.type === "test") { await sendTo(payload.email ? [payload.email] : null, "Test notification", "Notifications are working."); return new Response("ok"); }
  // Scheduled run: follow-ups and viewings due in the next 15 minutes (or overdue today and not yet notified).
  const now = new Date(); const soon = new Date(now.getTime() + 15 * 60000);
  const { data: leads } = await sb.from("leads").select("id,data");
  for (const l of leads ?? []) {
    const d = l.data; if (!d.follow_up_at || d.follow_up_notified || !d.assigned_to) continue;
    if (new Date(d.follow_up_at) <= soon) { await sendTo([d.assigned_to], "Follow-up due", "You have a follow-up due."); await sb.from("leads").update({ data: { ...d, follow_up_notified: true } }).eq("id", l.id); }
  }
  const { data: views } = await sb.from("viewings").select("id,data");
  for (const v of views ?? []) {
    const d = v.data; if (!d.at || d.notified || !d.assigned_to) continue;
    const at = new Date(d.at); if (at <= new Date(now.getTime() + 60 * 60000) && at > now) { await sendTo([d.assigned_to], "Viewing in the next hour", "Open Motorwise Desk for details."); await sb.from("viewings").update({ data: { ...d, notified: true } }).eq("id", v.id); }
  }
  return new Response("ok");
});
