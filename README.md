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

## 5. Camera service (runs on a PC in the restaurant)
Requirements: Windows/Linux PC on the same network as the CCTV recorder. Python 3.10+. An NVIDIA GPU is optional but recommended for more than 4 cameras.

```bash
cd vision
python -m venv .venv
.venv\Scripts\activate          # Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
copy config.example.yaml config.yaml   # then edit it
```

1. **Find each camera's RTSP URL** (check your DVR/NVR brand; examples are in `config.example.yaml`). Test it in VLC → Media → Open Network Stream.
2. **Draw table zones** for each camera:
   ```bash
   python calibrate.py --source "rtsp://..." --tables T1,T2,T3
   ```
   Click around each table *and its chairs*, then press `n` for the next table and `s` to save. Paste the output into `config.yaml`.
   The codes (T1, T2…) must match the **Code** column in Staff → Tables & QR.
3. Set `api_url` to your Vercel URL and `api_key` to the same value as `VISION_API_KEY`.
4. Run with a preview window to check detection:
   ```bash
   python table_watcher.py --show
   ```
   Then run it without `--show`, and set it to start automatically (Windows Task Scheduler → "At startup").

**How the decision works:** a person must be in a table's zone in ≥4 of the last 10 checks to mark it **occupied**. It turns **free** only after nobody has been seen there for 90s, so people going to the washroom don't flip it. Cups/plates with no people mark it **needs cleaning**. Tune all of this under `settings:` in `config.yaml`.

**Privacy:** video never leaves the restaurant. Only table codes and status are sent to the website.

---

## Making 360° and 3D food media
**360° spin (cheap, looks great):** put the plate on a turntable (a cheap rotating cake stand works). Fix the phone on a tripod. Take 24–36 photos while rotating in equal steps, with the same lighting and a plain background. Name them `01.jpg … 36.jpg`, resize to ~1000px, and upload them all at once in **Menu → 360° spin frames**.

**Real 3D + AR:** scan the dish with **Polycam**, **Luma AI** or **RealityScan** on a phone, export as **.glb** (keep it under ~5–10 MB), and upload it. Optionally export **.usdz** too, for the best AR experience on iPhones.

## Security notes
- Prices and totals are always recalculated on the server, so customers can't change prices.
- Payments are marked paid only after a verified Safepay signature.
- The `service_role` key and Safepay secrets live only in server environment variables.
- Staff permissions are enforced by Supabase Row Level Security, not only by the UI.
