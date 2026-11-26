# Restaurant Management System

```
┌──────────────────────── Restaurant ─────────────────────────┐        ┌──────────── Cloud ────────────┐
│  CCTV cameras ──RTSP──► PC running vision/table_watcher.py  │──HTTPS─►  Vercel (Next.js web app)   │
│                         (YOLO person + dish detection)      │        │   /menu      QR menu + cart   │
│                                                             │        │   /order/:id live status      │
│  Customer phone ──scan table QR──────────────────────────────────────►   /staff/*   kitchen, floor,  │
│                                                             │        │              menu & QR admin │
└─────────────────────────────────────────────────────────────┘        │        │            │         │
                                                                       │   Supabase      Safepay      │
                                                                       │ (DB, realtime,  (payments)   │
                                                                       │  auth, storage)              │
                                                                       └──────────────────────────────┘
```

| Folder | What it is |
|---|---|
| [web/](web/) | Next.js 16 website, deployed to Vercel |
| [supabase/](supabase/) | Database schema + optional demo data |
| [vision/](vision/) | Python camera service that runs **inside the restaurant**, not on Vercel |

## Features
- **QR ordering**: each table has its own QR → menu opens already linked to that table.
- **Menu with photo / 360° spin / real 3D + AR** ("View on your table" on phones).
- **Pay as you order** with Safepay (cards, wallets), or "pay at counter".
- **Kitchen board**: live orders, beep on new order, New → Preparing → Ready → Served.
- **Floor map**: live free / occupied / needs-cleaning from cameras, with manual override.
- **Admin**: edit menu, upload media, mark items sold out, manage tables, print QR cards.
- **Owner portal** (`/owner`): revenue, orders, busiest hours, top dishes, table performance, and customer **food reviews** (overall + per-dish stars).
- **Food reviews**: once an order is served, the customer's order page asks them to rate the meal and each dish.
- **Call waiter / request bill** from the menu or order page — staff see it live on every screen, with a push alert.
- **Wait-time estimate** on the order page, learned from the kitchen's real cooking times.
- **Kitchen timing**: ticket timers turn amber then red when late (target set in Owner → Settings); kitchen-speed report in Analytics.
- **Kitchen printing**: 🖨 per ticket, or auto-print every new order (80 mm receipt printers, plain browser printing).
- **Takeaway & delivery** for customers without a table QR (name, phone, address, delivery fee).
- **Split bill**: staff split a table's bill equally or by dish and print one slip per person; customers can split on their phone too.
- **Owner alerts by email**: nightly summary + instant alert for low ratings (WhatsApp can be added later in `web/src/lib/notify.ts`).
- **Staff management** in the Owner portal: add people, roles, reset passwords, deactivate; shift clock-in/out and sales per person.
- **Installable apps** for staff and owner (Add to Home screen) with push notifications.
- **Game corner** for customers waiting for food (`/games`, also on the order page).
- **Real food photos** on the menu; 360°/3D views are switched off (`NEXT_PUBLIC_SHOW_3D=true` brings them back).

---

## 0. Quick start (demo mode — no accounts needed)
```bash
cd web
npm install
npm run dev        # open http://localhost:3000
```
Without Supabase keys, the site runs on a **built-in demo menu** ([web/src/lib/demo-menu.ts](web/src/lib/demo-menu.ts)), with real 360° spins and 3D models. Ordering shows a confirmation, but nothing is saved. Staff pages need Supabase.

**Payments are switched off** (`NEXT_PUBLIC_ONLINE_PAYMENTS=false`), so every order is "pay at the counter". The Safepay code is already in place; turn it on at the end (see section 3).

### Demo media
- 360° spins + 3D models: rendered from free **CC0** food scans on [Poly Haven](https://polyhaven.com/models/food) by `node scripts/build-demo-media.mjs` (needs Chrome). Output goes to `web/public/media/`.
- Biryani photo: Wikimedia Commons, CC BY-SA 4.0. All credits are listed at `/credits`.
- Dishes without a photo show a styled placeholder until you upload your own in **Staff → Menu**.

## 1. Supabase (database)
1. Create a free project at <https://supabase.com>.
2. **SQL Editor** → paste and run [supabase/schema.sql](supabase/schema.sql). Optionally run [supabase/seed.sql](supabase/seed.sql) for demo data.
3. **Project Settings → API**: copy the URL, `anon` key and `service_role` key.

### Create your first admin
1. **Authentication → Users → Add user**: enter your email and a password (tick "auto confirm").
2. Run in SQL Editor (use your email):
   ```sql
   insert into public.staff (user_id, name, role)
   select id, 'Owner', 'admin' from auth.users where email = 'you@example.com';
   ```
   Repeat for kitchen staff with role `'kitchen'` or `'waiter'`. Those roles see only Kitchen and Floor.

### Owner portal + food reviews
1. **SQL Editor** → run [supabase/reviews.sql](supabase/reviews.sql) once.
2. Then run [supabase/upgrade_v2.sql](supabase/upgrade_v2.sql) once (waiter calls, timings, takeaway/delivery, shifts, push, settings) and [supabase/menu_photos.sql](supabase/menu_photos.sql) to give the demo dishes real photos.
3. Open <http://localhost:3000/owner> and enter the owner password (`OWNER_PASSWORD`, default **`123`**). **Change it in Vercel before going live** — a 3-character password can be guessed.
4. Without Supabase keys, the portal shows clearly-labelled demo data.

### Owner alerts (email now, WhatsApp later)
1. Create a free account at <https://resend.com>, make an API key → `RESEND_API_KEY`.
2. Set `OWNER_EMAIL` (or the email in Owner → Settings). Until you verify a domain in Resend, mail can only go to the address you signed up to Resend with.
3. Set `CRON_SECRET` to a long random string in Vercel. [web/vercel.json](web/vercel.json) runs the nightly summary at 23:00 Pakistan time (18:00 UTC).
4. Owner → Settings → **Send test alert**.

### Push notifications + installable apps
1. Run `npx web-push generate-vapid-keys` once and put the keys in `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (and your email in `VAPID_SUBJECT`).
2. On each staff tablet/phone: open `/staff`, **Add to Home screen**, then tap **🔔 Enable alerts** in the header. Kitchen gets new orders; waiters get waiter calls, bill requests and unhappy-guest alerts. The owner turns alerts on in Owner → Settings.
3. iPhone: push works only after adding the app to the Home screen (iOS 16.4+).

### Kitchen printer
Install the receipt printer on the kitchen PC/tablet as a normal printer. Use 🖨 on a ticket, or tick **Auto-print new orders** on the kitchen screen. For printing without the print dialog, start Chrome with `--kiosk-printing` and make the receipt printer the default.

## 2. Run the website locally
```bash
cd web
cp .env.example .env.local     # fill in the values
npm install
npm run dev                    # http://localhost:3000
```
Staff login: <http://localhost:3000/staff/login>

## 3. Safepay (online payments, Pakistan)
1. Sign up at <https://getsafepay.com> and open the **sandbox** dashboard.
2. Developers → API keys: copy the **API key** → `SAFEPAY_API_KEY` and the **v1 secret** → `SAFEPAY_V1_SECRET`.
3. Developers → Webhooks: add `https://YOUR-APP.vercel.app/api/payments/safepay/webhook` and copy the secret → `SAFEPAY_WEBHOOK_SECRET`.
4. Place a test order with a sandbox card. **Check the webhook log in Vercel once.** If Safepay's payload shape differs, adjust `findTracker` / `isPaid` in [the webhook route](web/src/app/api/payments/safepay/webhook/route.ts). The redirect-back path (signature verified) already marks orders paid on its own.
5. When live: switch to production keys and set `SAFEPAY_ENVIRONMENT=production`.

Until Safepay keys are set, customers can still order with "Pay at counter".

## 4. Deploy to Vercel
1. Push this repo to GitHub, then **Import** it in Vercel.
2. Set **Root Directory = `web`**.
3. Add every variable from [web/.env.example](web/.env.example) under Settings → Environment Variables. Set `NEXT_PUBLIC_SITE_URL` to your final domain, because QR codes contain it.
4. Deploy. Then go to **Staff → Tables & QR → Print QR cards** and stick one on each table.

> If you change domains later, reprint the QR codes. Pressing "↻ QR" on a table makes its old printed code stop working.

## 5. CCTV cameras (table detection)
A PC inside the restaurant watches the CCTV cameras and sends only **table status** to the website. Video never leaves the restaurant. Cameras and table zones are managed on the website in **Staff → 📷 Cameras**.

**One-time database update:** run [supabase/cameras.sql](supabase/cameras.sql) in Supabase → SQL Editor.

### What you need
- A Windows 10/11 PC that stays on, wired to the same network as the CCTV recorder (DVR/NVR).
  A normal PC handles ~4 cameras; an NVIDIA GPU handles 10+.
- The recorder's **IP address, username and password** (usually on a sticker or in its menu → Network).
- RTSP must be enabled on the recorder (Hikvision: Configuration → Network → Advanced → Integration Protocol; Dahua: Network → Port / RTSP).

### Set up the camera PC
1. Install **Python 3.11** from python.org (tick "Add python.exe to PATH").
2. Copy the [vision/](vision/) folder to the PC, e.g. `C:estaurantision`.
3. On the website open **Staff → Cameras → "How to set up the camera PC"**, copy the command, and run it in **PowerShell as Administrator** inside that folder. [setup_windows.ps1](vision/setup_windows.ps1):
   installs everything (GPU version if there is an NVIDIA card), writes `config.yaml`, checks the key, and registers a Windows task that starts the service at boot and restarts it if it crashes.
4. The **Camera PC** dot on the Cameras page turns green within ~20 s.

### Add cameras (on the website)
1. **+ Add camera** → name it, pick the brand (Hikvision / Dahua build the stream address from IP + login + channel; other brands paste the RTSP URL).
2. The status turns **Online** (or shows the error, e.g. wrong password).
3. **✏️ Table zones** → the PC sends one still picture → click around each table **and its chairs** → **Done** → **Save zones**. Changes reach the PC within ~20 s.
4. Fine-tune timings under **Detection settings**.

Check it is working on **Staff → Floor**: a green dot on a table = its camera is reporting; the label shows 📷 camera or ✋ manual.

### Troubleshooting
| Dashboard shows | Fix |
|---|---|
| Camera PC: not connected | PC off, no internet, or the task stopped: `Start-ScheduledTask RestaurantCameraService`. Log: `vision\logs\watcher.log` |
| Camera: Not working - cannot connect | Wrong IP/port/password, RTSP off on the recorder, or the PC is on a different network. Test the URL in VLC → Media → Open Network Stream |
| Tables flip when waiters pass | Raise "seen in at least … of the last 10 checks" |
| Table stays occupied too long | Lower "mark free after" seconds |

**Live preview on the PC:** `Stop-ScheduledTask RestaurantCameraService`, then `.venv\Scripts\python table_watcher.py --show` (q to quit), then `Start-ScheduledTask RestaurantCameraService`.

**Test without cameras:** add a camera with brand **Video file** and path `demo/restaurant_overhead.mp4` (any video of people at tables). Add `--record out.mp4` to save an annotated video.

**How the decision works:** a person must be in a table's zone in ≥4 of the last 10 checks to mark it **occupied**. It turns **free** only after nobody has been seen there for 90s, so people going to the washroom don't flip it. Cups/plates with no people mark it **needs cleaning**.

**Privacy:** video is processed on the PC. The only image that ever leaves it is the single still picture an admin requests to draw zones; it is stored in a private bucket that only admins can view.

## Making 360° and 3D food media
**360° spin (cheap, looks great):** put the plate on a turntable (a cheap rotating cake stand works). Fix the phone on a tripod. Take 24–36 photos while rotating in equal steps, with the same lighting and a plain background. Name them `01.jpg … 36.jpg`, resize to ~1000px, and upload them all at once in **Menu → 360° spin frames**.

**Real 3D + AR:** scan the dish with **Polycam**, **Luma AI** or **RealityScan** on a phone, export as **.glb** (keep it under ~5–10 MB), and upload it. Optionally export **.usdz** too, for the best AR experience on iPhones.

## Security notes
- Prices and totals are always recalculated on the server, so customers can't change prices.
- Payments are marked paid only after a verified Safepay signature.
- The `service_role` key and Safepay secrets live only in server environment variables.
- Staff permissions are enforced by Supabase Row Level Security, not only by the UI.
