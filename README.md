# Salad Karo

Salad delivery storefront + **cloud-kitchen platform**. Customers order on the website; each order is routed automatically to the nearest partner kitchen (a home kitchen run by a family), which accepts, cooks and delivers it from its own login on any phone or computer.

| Part | Stack |
| --- | --- |
| `frontend/` | React 18 · TypeScript · Vite · Tailwind CSS · TanStack Query |
| `backend/` | Node 18+ · Express 5 · MongoDB (Mongoose) · JWT in httpOnly cookies · Razorpay · Cloudinary |

---

## Roles

| Role | Who | Can do |
| --- | --- | --- |
| `super_admin` | Platform owner | Everything: kitchens, team logins, store settings, menu, plans, customers, all orders, reassigning orders |
| `admin` | Store manager | All orders, menu, plans, customers; view kitchens and settings (can't change team or settings) |
| `kitchen` | Partner kitchen login | Only **their kitchen's** orders: accept → prepare → ready (or deliver themselves), “Can't take” an order, pause/resume their kitchen, see their earnings |
| `delivery` | Delivery partner (rider) | Go online, accept nearby delivery requests, share live location, pick up, deliver with the customer's 4-digit code, see earnings & payouts |
| `user` | Customer | Shop, pay, track orders (live rider map) |

### How people log in

| Who | How |
| --- | --- |
| Customers | `/login` — **mobile number + 6-digit OTP** (SMS) or **Google**. First OTP login creates the account and asks for the name. Email + password sign-up was removed. |
| Kitchen & delivery partners | `/login` with the mobile number the owner registered (OTP), or `/staff/login` if the owner also gave them an email + password |
| Owner & managers | `/staff/login` — email + password |

OTP security: codes are stored only as an HMAC, expire in 5 minutes, allow 5 wrong tries, 30 s between SMS and max 5 SMS per number per hour (stored in MongoDB, so it holds on every serverless instance). A verified number belongs to one account only. Changing a verified number needs an OTP on the new number.

### How delivery works

1. The kitchen accepts and cooks the order, then taps **Food is ready**.
2. Online delivery partners near the kitchen (Store settings → *Request radius*) see it under **New delivery requests** — first to tap **Accept** gets it (atomic, no double booking). The owner can also assign a rider from the order drawer.
3. The rider picks it up (**Out for delivery**) — their phone shares GPS every ~15 s and the customer sees the rider move on a live map.
4. At the door the customer reads the **4-digit delivery code** from their order page; the rider enters it to mark the order delivered (cash orders are marked collected).
5. Rider pay = *pay per delivery* + *pay per km* (kitchen → customer), set in Store settings. The owner records rider payouts from **Delivery partners → Payouts**.

Without any riders, kitchens keep delivering orders themselves exactly as before.

### How an order is routed

1. Customer places an order (COD immediately, online after Razorpay payment is verified).
2. The API picks the **nearest kitchen** that is *on*, *accepting orders* and whose delivery radius covers the customer's map pin (ties go to the kitchen with fewer open orders) — see `backend/src/services/kitchen.service.js`.
3. If no kitchen fits, the order stays **Unassigned** and the owner sends it to a kitchen from *Orders* (the dashboard shows an alert).
4. A kitchen can tap **“Can't take”** before cooking starts; the order goes to the next nearest kitchen, or back to the owner.
5. The panel polls every 20 s and rings + shows a notification for new orders.

Kitchen earnings = food subtotal × (100 − commission %) for delivered orders. Delivery fee and tax stay with the platform.

### Paying kitchens (payouts)

*Kitchens → Balance due → Payouts* shows what each kitchen earned, what you've paid and what is still due. The owner records every UPI / bank / cash payment there (amount, date, UTR). Kitchen partners see the same numbers under *My kitchen → Payouts*.

---

## Managing the store (admin panel)

| Page | What it controls |
| --- | --- |
| **Home page & banners** | Top slider, “Offers for you” cards, full-width banners, **welcome popup**, **animated banners** (Zomato-style: 8 colour themes, 5 animations, emoji stickers, coupon codes — no image needed), picture / GIF banners, app-start **splash screen**, announcement bar, brand hero, home sections, category photos, footer social links |
| **Delivery partners** | Who is online, live map of riders, active orders, deliveries today, balance due, payouts |
| **Offers & coupons** | Discount codes (% off with cap, flat ₹ off, free delivery), minimum order, first-order-only, usage limits, expiry, public or secret |
| **Menu & salads** | Salads, prices, photos (uploaded to Cloudinary), nutrition |
| **Store settings** (owner) | Open/close switch, opening hours (+ automatic open/close), tax, delivery fee, free-delivery threshold, payment methods, service radius, contact details |

- **Images**: every photo, banner and GIF is uploaded from the panel straight to Cloudinary (`saladkaro/salads/<salad>/`, `saladkaro/banners/`, `saladkaro/categories/`, `saladkaro/brand/`). The frontend ships no food photos.
- **Coupons**: discount comes off the item total, GST is charged on the discounted amount, kitchens are paid on the full food value. Tapping a coupon on the home page pre-applies it at checkout.
- **Ratings**: customers rate delivered orders (1–5 ★). Each salad's rating updates automatically; the dashboard shows the average.
- **Bulk order actions**: Orders → List → tick orders → change status, send to a kitchen, mark cash collected, or delete (owner only; live orders must be cancelled first).

### How online payment is secured

1. The server prices the cart from the database and creates the Razorpay order for that exact amount.
2. After payment the browser sends the ids + signature; the server checks the HMAC-SHA256 signature (timing-safe), that the order belongs to the customer, that the payment id isn't reused, and asks Razorpay for the payment (same order, same amount, captured — an authorized payment is captured).
3. The order is marked paid with one atomic update, so the browser callback and the webhook can't place it twice.
4. Cancelling a paid online order (by the customer, the panel or a bulk action) refunds it in full through Razorpay. If Razorpay refuses, the order shows "Customer not refunded yet" with a **Retry refund** button.

### Other protections

- Passwords: bcrypt (12 rounds); 8 wrong passwords lock the account for 15 minutes (stored in the DB, so it holds on every serverless instance).
- Sessions: httpOnly cookies, rotating refresh tokens, "log out everywhere"; CSRF header check + strict CORS.
- Google sign-in into an old email/password customer account removes that password (someone could have registered the email before the real owner).
- Every input is whitelisted and type-coerced (no NoSQL operator injection); links admins enter can't be `//` or `\` open redirects.
- Production refuses to start with JWT secrets shorter than 32 characters.

### Onboarding a kitchen family

1. **Admin → Kitchens → Add kitchen**: name, phone, address, map pin (“Pick on map” or “I'm at the kitchen”), delivery radius, commission.
2. In the kitchen's row choose **Create login** (or *Team & access → Add login → Kitchen partner*). Share the generated email + password on WhatsApp.
3. The family signs in at `/login` and lands on their **Order board**. They keep *Accepting orders* on during cooking hours.

---

## Project structure

```
frontend/
├── index.html
├── public/
│   ├── logo/                # ALL brand assets (see "Logos" below)
│   └── manifest.json        # PWA manifest
└── src/
    ├── main.tsx             # entry: router, Google OAuth, root error boundary
    ├── app/                 # App.tsx (routes) · providers.tsx (global providers)
    ├── components/
    │   ├── admin/           # AdminLayout (sidebar shell), AdminRoute (role guard), AdminUI (panel UI kit)
    │   ├── auth/            # Google sign-in button
    │   ├── common/          # ErrorBoundary, Logo, Toaster, ScrollToTop, BackToTopButton
    │   ├── layout/          # Header, Footer, BottomDock (cart bar + phone tab bar)
    │   ├── location/        # delivery location chip + map picker
    │   └── store/           # SaladCard, AddButton, CartBar, QtyStepper, small bits
    ├── contexts/            # Auth, Cart, Likes, Location, OrderHistory, Overlay, AdminData
    ├── hooks/               # useSalads, useStoreSettings, useMyKitchen, useNewOrderAlerts
    ├── lib/                 # api client, geo, image, razorpay, orderStatus, lazyWithRetry
    ├── pages/
    │   ├── store/           # Home, Menu, SaladDetail, Membership, Checkout
    │   ├── account/         # Profile, OrderDetail, Likes
    │   ├── auth/            # Login, Register
    │   ├── info/            # About + policy pages
    │   └── admin/           # Dashboard, Orders, Kitchens, MyKitchen, Salads, Memberships,
    │                        # Users, UserDetail, Team, Profile, Settings
    └── styles/index.css     # Tailwind + shared UI kit classes (.btn, .field, .chip, .table-flat…)

backend/
├── index.js                 # entry: loads env, starts the server / exports app for Vercel
└── src/
    ├── app.js               # Express app: CORS, security headers, rate limit, CSRF, routes
    ├── config/              # env, MongoDB, Cloudinary
    ├── controllers/         # auth, order, salad, membership, kitchen, staff, customer, dashboard, settings
    ├── middlewares/         # auth (role guards), security (rate limit, CSRF)
    ├── models/              # user, order, salad, membership, kitchen, settings
    ├── routes/              # index.js mounts every *.routes.js under /api
    ├── services/            # kitchen.service.js — order routing & earnings
    ├── scripts/             # create-super-admin, reset-super-admin
    └── utils/               # token, validation, geo helpers
```

## Getting started

```bash
# Backend
cd backend
cp .env.example .env.local        # fill MONGODB_URL, JWT secrets, Razorpay, Cloudinary, Google client id
npm install
SEED_SUPER_ADMIN_EMAIL=you@example.com npm run seed:super-admin   # once — prints a password if you don't set one
npm run dev                       # http://localhost:3030

# Frontend (new terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev                       # http://localhost:8080 — /api is proxied to the backend
```

| Command | Where | What |
| --- | --- | --- |
| `npm run dev` | both | Dev server (nodemon / Vite) |
| `npm run build` | frontend | Production build to `dist/` |
| `npm run typecheck` · `npm run lint` | frontend | TypeScript / ESLint |
| `npm run seed:super-admin` | backend | Create the first owner account |
| `npm run reset:super-admin` | backend | Emergency: re-enable an owner and reset the password (`RESET_SUPER_ADMIN_EMAIL`, `RESET_SUPER_ADMIN_PASSWORD`) |
| `npm run seed:banners` | backend | Add the 7 ready-made animated banners (same as the button in *Home page & banners*; safe to run twice) |

Without an SMS provider, development prints the OTP in the backend console and shows it on the login screen (“Test mode”). Production refuses to send OTPs until `SMS_PROVIDER` is set — customers can still use Google.

Without Razorpay keys, development uses a simulated payment; production refuses online payment until keys are set.

## Deployment (Vercel)

- **Backend**: its own Vercel project from `backend/` (`vercel.json` routes everything to `index.js`). Set the variables from `backend/.env.example` in the Vercel dashboard (`NODE_ENV=production`).
- **Frontend**: Vercel project from `frontend/`. `frontend/vercel.json` rewrites `/api/*` to the backend URL so auth cookies stay first-party — update that URL if the backend domain changes.

### Go-live checklist

0. **Rotate leaked credentials first.** An old commit of this public repo contains `backend/.env` with the MongoDB password that is still in use. In MongoDB Atlas → Database Access, change that user's password (or create a new user and delete the old one), then update `MONGODB_URL` locally and on Vercel. Also generate fresh `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (48 random bytes each; this logs everyone out once).
1. **Backend env on Vercel** — `MONGODB_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (two different 48-byte random strings), `GOOGLE_CLIENT_ID`, `FRONTEND_URL=https://saladkaro.com`, `NODE_ENV=production`.
2. **Cloudinary** — `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Without them the admin panel can't upload photos, banners or GIFs.
3. **Razorpay live keys** — `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`. Production refuses online payment while they are missing or placeholders (COD still works).
   **Webhook** — Razorpay Dashboard → Settings → Webhooks → URL `https://<backend>/api/orders/razorpay/webhook`, events `payment.captured` + `order.paid`, then put its secret in `RAZORPAY_WEBHOOK_SECRET`. This places the order even if the customer closes the browser right after paying.
4. **SMS for phone login** — pick one provider and set `SMS_PROVIDER` + its keys on the backend (see `backend/.env.example`): MSG91 (needs a DLT-approved OTP template in India), Twilio, Fast2SMS or 2Factor. Check `/api/health` → "Phone OTP (SMS): Ready".
5. **Frontend env on Vercel** — `VITE_GOOGLE_CLIENT_ID`. Check the backend URL in `frontend/vercel.json`.
6. **Google Cloud Console** — add the live domain to the OAuth client's *Authorized JavaScript origins*.
7. **First run** — `npm run seed:super-admin` (once), sign in at `/staff/login`, then: *Store settings* → hours, fees, rider pay; *Kitchens* → add kitchens + logins; *Delivery partners* → add riders; *Home page & banners* → **Add ready-made animated banners**; *Offers & coupons* → a welcome coupon.
8. **Smoke test** — place one COD order and one online order, move it through the kitchen board to Delivered, rate it, and record a payout.

## Logos

Everything lives in `frontend/public/logo/` and is generated from `logo-original.png`:

| File | Size | Used for |
| --- | --- | --- |
| `logo.png` | 256 px, transparent | Header, admin panel, error page (light backgrounds) |
| `logo-badge.png` | 256 px, on white disc | Footer, admin sidebar, Razorpay checkout (dark backgrounds) |
| `favicon.ico` | 16 / 32 / 48 px | Browser tab |
| `favicon-16x16.png`, `favicon-32x32.png` | | Browser tab (PNG) |
| `apple-touch-icon.png` | 180 px, white background | iPhone home screen |
| `icon-192.png`, `icon-512.png` | transparent | PWA / Android, Google search logo |
| `icon-maskable-512.png` | 512 px, safe-zone padding | Android adaptive icon |
| `og-image.png` | 1200 × 630 | WhatsApp / social link previews |
| `logo-original.png` | 1314 px | Master file — don't use directly on pages |
