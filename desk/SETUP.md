# Motorwise Desk: setup

Motorwise Desk is a private web app. You add it to both iPhones' Home Screens and it works like an app. It doesn't need a Claude account. It runs on two free services:

- **Supabase** stores the shared data, your two logins, and the photos, receipts and PDFs. Everything is private.
- **Netlify** hosts the app at its own web address.

Until Supabase is connected, the app runs in **sample mode**. Practice data stays on that one phone and nothing goes to customers. Sample mode is the best way to try everything first.

---

## 1. Put the app online (Netlify, about 5 minutes)

1. Go to **app.netlify.com/drop** and create a free account.
2. Drag the whole `motorwise-desk` folder onto the page.
3. Netlify gives you an address like `something.netlify.app`. Rename it under **Site configuration > Change site name**, for example `motorwise-desk`.
4. Open that address on your iPhone in Safari. You're now in sample mode.

Netlify has no password on the page itself. The data is protected by the Supabase sign-in, and sample data only exists on the phone it was made on.

## 2. Create the database (Supabase, about 10 minutes)

1. Go to **supabase.com** and create a free account and a new project. Choose the **London** region and set a strong database password.
2. Open **SQL Editor > New query**, paste in all of `supabase/schema.sql`, and press **Run**.
3. Go to **Project Settings > API** and copy the **Project URL** and the **anon public** key.
4. Open `js/config.js` and paste them in:
   ```js
   SUPABASE_URL: "https://xxxx.supabase.co",
   SUPABASE_ANON_KEY: "eyJ...",
   ```
5. Drag the folder onto Netlify again: open your site, go to **Deploys**, and drop the folder there.

The anon key is designed to be public. The security rules in `schema.sql` only let the two team emails see anything.

## 3. Add the two of you

1. In Supabase go to **Authentication > Users > Add user > Create new user**. Add each email with a password, and tick **Auto confirm**.
2. In **SQL Editor**, run this with your real emails and names:
   ```sql
   insert into team_members (email, name) values
     ('jay@example.com', 'Jay'),
     ('second.person@example.com', 'Their name');
   ```
3. Under **Authentication > URL Configuration**, set the **Site URL** to your Netlify address. This makes the "Forgot password" email link work.

Anyone not on `team_members` can't read or change anything, even if they make an account.

## 4. Install on both iPhones

1. Open the Netlify address in **Safari**. Chrome on iPhone can't install apps.
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open **MW Desk** from the Home Screen and sign in.
4. Go to **Admin > Notifications**, tap **Turn on**, then tap **Allow**.

## 5. Notifications when the app is closed (about 15 minutes)

This step needs a computer with Node installed.

1. Generate push keys: `npx web-push generate-vapid-keys`.
2. Paste the **public** key into `js/config.js` as `VAPID_PUBLIC_KEY`, then redeploy to Netlify.
3. Install the Supabase CLI and run `supabase login`, then `supabase link`. Then deploy the function and set its keys:
   ```
   supabase functions deploy notify --no-verify-jwt
   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_CONTACT=enquiries@motorwisehereford.co.uk
   ```
4. Alert both of you about new leads: go to **Database > Webhooks > Create**, choose table `leads`, event **Insert**, type **Supabase Edge Functions**, and function `notify`.
5. Alert about follow-ups and viewings: in **SQL Editor**, turn on `pg_cron` and `pg_net` under **Database > Extensions**, then run:
   ```sql
   select cron.schedule('mw-reminders', '*/15 * * * *', $$
     select net.http_post(url := 'https://YOUR-PROJECT.supabase.co/functions/v1/notify',
       headers := '{"Content-Type":"application/json"}'::jsonb, body := '{"type":"tick"}'::jsonb) $$);
   ```
6. On **each** iPhone, open the installed app, go to **Admin > Notifications**, tap **Turn on** and then **Send test**. A test alert should arrive within seconds. Lock the phone and send another test to check it shows on the lock screen.

Who gets what:
- **New enquiry nobody has picked up:** both of you.
- **Lead assigned to one person:** only that person.
- **Follow-ups and viewings:** only the person they're assigned to.

Lock-screen text never includes names, numbers or prices.

## 6. Optional services

| Service | What it adds | What you need |
|---|---|---|
| **Email the pack** | Sends the PDFs to the customer's email from your domain | A confirmed domain, a free Resend account with the domain verified, then `supabase functions deploy send-pack` and `supabase secrets set RESEND_API_KEY=... FROM_EMAIL="Motorwise Hereford <documents@yourdomain>"`. Then tick **Admin > Connected services > Email sending is set up**. Until then, packs go through the iPhone share sheet (WhatsApp, Mail, Messages or AirDrop). |
| **Vehicle lookup** | Fills in make, colour, fuel, year and MOT date from the registration | A free DVLA Vehicle Enquiry Service API key, then `supabase functions deploy vehicle-lookup` and `supabase secrets set DVLA_API_KEY=...`, then tick **Vehicle lookup is set up**. The model and version still need typing, because DVLA doesn't provide them. |
| **Automatic WhatsApp import** | Customer WhatsApp messages appear on leads automatically | The WhatsApp Business Platform (Meta), which needs its own number, a Meta business account and a webhook. It isn't built yet. For now, paste messages into the lead using "They said" and "We said". |

---

## Before you issue real handover packs

The app won't send a pack until its wording is approved. Each approval is recorded with who approved it and when. The wording supplied is a starting draft written from public guidance. It has **not** been checked by a lawyer.

Before approving, get advice on these:

1. **Sales terms, buyer's rights, complaints and privacy wording:** a solicitor, or a trade body such as the Motor Ombudsman, NFDA or IMI. The 14-day goodwill look-over must not read as a warranty.
2. **Distance and off-premises sales:** if you agree a sale by phone or WhatsApp before the buyer visits, they may have a 14-day right to cancel. The wording and a model cancellation form need adviser sign-off.
3. **VAT:** check with your accountant whether you need to register, and whether the second-hand margin scheme applies. Set this in **Admin > Business details**.
4. **ICO data protection fee:** you keep customer names, addresses and signatures, so you probably need to pay this. Check on ico.org.uk.
5. **Business identity:** in **Admin > Business details**, fill in your legal name (or company name and number), invoice address, website and VAT number when they're confirmed.

## What iPhones can and can't do

- Notifications only work when the app has been **added to the Home Screen** (iOS 16.4 or later) and you've tapped **Allow**. They don't work in a Safari tab.
- If you delete the Home Screen icon, notifications stop. Reinstall the app and turn them on again.
- Sharing PDFs opens the normal iPhone share sheet. Emailing directly from the app needs the email service in step 6.
- The camera opens from **Take photo**. Uploads keep the original photo and make a smaller copy for listings.
- The app works without signal for screens you've already opened, but saving changes needs a connection.
- Sample mode data lives only in that phone's Safari storage. iOS can clear it if the phone runs very low on space. Live data in Supabase isn't affected.

## Backups

Go to **Admin > Reports, exports and backups > Download full backup** once a week and save the file to iCloud Drive. The free Supabase plan doesn't keep automatic backups. Photos and PDFs stay in Supabase Storage.

## Free plan limits (these change, so check each site)

- **Supabase free:** 500 MB of data and 1 GB of file storage. The project pauses after a week with no use; open the app or the Supabase dashboard to wake it. When you have more than a few hundred photos, move to Pro at about $25 a month.
- **Netlify free:** easily enough for two people.
