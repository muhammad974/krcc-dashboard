# KRCC Dashboard: Node.js server + Supabase database

- `server.js`  = the backend (Node.js, no npm packages needed)
- `public/`    = the dashboard
- `supabase/schema.sql` = creates the database tables (run once)
- `start.bat`  = double-click to run on Windows
- `public/site-editor.js` + `public/site-defaults.json` = the Website editor page in the dashboard

## 1. Supabase (database)
1. Go to supabase.com, sign in, **New project** (save the database password somewhere).
2. Open **SQL Editor > New query**, paste everything from `supabase/schema.sql`, click **Run**. It should say "Success".
3. Open **Project Settings > API** and copy:
   - **Project URL**  -> `SUPABASE_URL`
   - **service_role** key (the secret one, NOT anon) -> `SUPABASE_SERVICE_KEY`
   The service_role key gives full access. Keep it only in `.env` on the server. Never put it in the website, in `public/`, or on GitHub.

## 2. Run on your Windows PC
1. Install Node.js (LTS) from nodejs.org (version 18 or newer).
2. Double-click `start.bat`. First time it creates `.env` and opens it in Notepad. Fill in:
   `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SESSION_SECRET` (32+ random characters), `ADMIN_EMAIL`, `ADMIN_PASSWORD` (10+ characters). Save, close, run `start.bat` again.
3. Open http://localhost:3000 and sign in.
(Mac/Linux: run `./start.sh` or `node server.js`.)

## 3. Put it online (so the website form can reach it)
Your PC is only reachable while it is on. For a real live address, run the same folder on any Node.js host (a VPS, Render, Railway, etc.):
- Start command: `node server.js`
- Add the same settings from `.env` as environment variables, plus `COOKIE_SECURE=true` and `TRUST_PROXY=true` (the host must serve it over https).
- Do not upload the `.env` file itself.

## 4. Connect your website (form + editable content)
Use the updated website project (`krcc-website-editable.zip`). In it, copy `.env.example` to `.env` and set
`VITE_API_URL` to your server address (no trailing slash). Put the website address in this server's
`ALLOWED_ORIGINS`. Build and deploy the website. Now:
- quote requests from the website appear in **Leads** (the email via EmailJS keeps working too);
- everything you change in **Website editor** appears on the website after you press Save (about 30 seconds).

## Updating from the previous version
Run the whole `supabase/schema.sql` again in the Supabase SQL Editor (it is safe to repeat).
It adds the new table for website content and the `site-media` storage bucket for uploaded pictures.
Without it, saving website changes and uploading pictures will show an error.

## Good to know
- One admin account. Change the password by editing `ADMIN_PASSWORD` in `.env` and restarting.
- Download backups regularly (Leads page > Excel backup / full JSON backup). Check Supabase's current plan limits and backup rules; free projects can be paused when unused.
- Not included yet: email/WhatsApp alerts, multiple users, editing vendor logos / page layout from the dashboard.
- The sidebar no longer shows the old Services / Projects / Testimonials lists: they were never connected to the website. Use **Website editor** instead.

## Certificates (new)
Dashboard > Website editor > **Certificates** tab: add, edit, reorder, duplicate and delete certificates (title + description in English/Arabic, picture/scan, optional PDF, optional "valid until").
1. Run the new block at the bottom of `supabase/schema.sql` once in the Supabase SQL Editor (it allows the new `certificates` key).
2. The website reads the list from `GET /api/site` -> `certificates` (array of `{id, order, titleEn, titleAr, descEn, descAr, image, pdf, validUntil}`). If the key is missing, the website keeps its built-in certificates. `image`/`pdf` are full URLs (empty = none). In the website's Certificates section, render this array instead of the hard-coded cards, e.g.:
```js
const certs = (site.certificates && site.certificates.length) ? site.certificates : BUILT_IN_CERTS;
certs.map(c => ({ title: lang==='ar' ? (c.titleAr||c.titleEn) : c.titleEn, desc: lang==='ar' ? (c.descAr||c.descEn) : c.descEn, img: c.image, pdf: c.pdf, validUntil: c.validUntil }))
```
