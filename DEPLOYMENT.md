# Hajri Deployment Guide — Cloudflare Pages + Render + Neon PostgreSQL

This guide walks you through deploying Hajri for commercial/production use using:
- **Database:** Neon PostgreSQL (via Prisma ORM)
- **Backend:** Node.js + Express + TypeScript on Render Web Service
- **Frontend:** React + TypeScript + Vite SPA on **Cloudflare Pages** (with same-origin Pages Function proxy for first-party cookies)

> [!IMPORTANT]
> **Why Cloudflare Pages instead of Vercel Hobby?**
> - **Vercel Hobby (Free):** Strictly **personal, non-commercial use only** (client/business/contractor deployments violate Hobby terms and require Vercel Pro).
> - **Cloudflare Pages Free:** Explicitly **permits commercial, business, and client sites** (500 builds/month, 20,000 files, 25 MiB max asset size; no uptime SLA).
> - **Render Free Web Service:** Spins down after ~15 minutes of inactivity (~1 min cold start on next request); ephemeral filesystem (no local uploads). *Use a paid plan later if zero cold starts are needed.*
> - **Neon Free PostgreSQL:** Built-in connection pooling, scale-to-zero after ~5 minutes of inactivity, limited point-in-time restore window. Always keep manual `pg_dump` backups!

---

## 1. Create / Prepare Your Neon PostgreSQL Database

1. Open your Neon project **Dashboard → Connection Details**.
2. Copy **both** connection strings:
   - **Pooled connection string** (hostname contains `-pooler`): used for `DATABASE_URL`
   - **Direct connection string** (hostname does **not** contain `-pooler`): used for `DIRECT_URL` (Prisma Migrate)
3. Ensure both include `sslmode=require`. Add `&pgbouncer=true&connection_limit=5` to `DATABASE_URL`:
   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require&pgbouncer=true&connection_limit=5"
   DIRECT_URL="postgresql://USER:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require"
   ```

---

## 2. Configure & Test Backend Locally (Windows PowerShell)

```powershell
cd backend
Copy-Item .env.example .env
# Edit backend\.env locally with your real Neon DATABASE_URL, DIRECT_URL, and a strong random JWT_SECRET.
# Never commit backend\.env or paste credentials into chat.
```

Generate a strong random `JWT_SECRET` in PowerShell:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
```

Apply the existing migration safely to Neon, verify status, build, and run:

```powershell
npm ci --include=dev
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
npm test
npm run build
npm run dev
```

Verify health endpoints in a second PowerShell window:

```powershell
Invoke-RestMethod http://localhost:4000/health
Invoke-RestMethod http://localhost:4000/health/db
```

---

## 3. Run the Frontend Locally (Windows PowerShell)

From the project root:

```powershell
Copy-Item .env.example .env.local
# Leave VITE_API_BASE_URL empty locally — Vite proxies /api and /health to http://localhost:4000.
npm run dev
```

Open [http://localhost:8080](http://localhost:8080).

*(To test without a database locally, run `npm --prefix backend run dev:preview` instead of `npm run dev` inside `backend/`.)*

---

## 4. Deploy Backend on Render

You can deploy via the included [render.yaml](render.yaml) Blueprint or manually:

1. Push the repository to GitHub (confirm **no** `.env` or `.env.local` files are committed).
2. In Render Dashboard → **New + → Web Service** → connect your GitHub repository.
3. Configure:
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm ci --include=dev && npm run build`
     *(Note: `--include=dev` is required so `prisma` CLI and `typescript` are installed even when `NODE_ENV=production`.)*
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
4. Set these **Environment Variables** in Render:

| Variable | Value |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22` |
| `DATABASE_URL` | Your Neon **pooled** URL (`...-pooler...?sslmode=require&pgbouncer=true&connection_limit=5`) |
| `DIRECT_URL` | Your Neon **direct** URL (`...?sslmode=require`) |
| `JWT_SECRET` | Strong random secret (≥ 32 characters) |
| `JWT_EXPIRES_IN` | `7d` |
| `CORS_ORIGIN` | Your Cloudflare Pages URL (e.g. `https://hajri.pages.dev`, no trailing slash; comma-separate if you add a custom domain) |
| `COOKIE_SAMESITE` | `lax` *(first-party via Cloudflare Pages Function proxy)* |
| `COOKIE_SECURE` | `true` |
| `COOKIE_DOMAIN` | *(Leave empty)* |
| `ADMIN_CLEANUP_KEY` | Optional strong secret for `POST /api/admin/cleanup` |

5. Deploy and note your Render URL (e.g. `https://hajri-api.onrender.com`).
6. Verify your live backend (first request after sleep may take ~1 minute):
   ```powershell
   Invoke-RestMethod https://hajri-api.onrender.com/health
   Invoke-RestMethod https://hajri-api.onrender.com/health/db
   ```

---

## 5. Run Prisma Migrations on Neon (Safe & Idempotent)

From `backend/` (with `backend\.env` configured locally, or by setting `DATABASE_URL` and `DIRECT_URL` in your terminal session):

```powershell
cd backend
npx prisma migrate deploy
npx prisma migrate status
```

`prisma migrate deploy` applies only pending SQL files in `backend/prisma/migrations/` and never drops existing data.

---

## 6. Deploy Frontend on Cloudflare Pages (Option A: Same-Origin Proxy)

This project includes:
- `public/_redirects` — SPA fallback (`/* /index.html 200`) so refresh and direct route navigation work.
- `public/_headers` — security headers (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`).
- `functions/api/[[path]].ts` — same-origin proxy forwarding `/api` and `/api/*` to Render.
- `functions/health/[[path]].ts` — same-origin proxy forwarding `/health` and `/health/db` to Render.

Because the browser only talks to your Cloudflare Pages origin, auth cookies (`hajri_session`) and CSRF cookies (`hajri_csrf`) remain **first-party** (`SameSite=Lax`) and work cleanly in Safari and strict privacy browsers without requiring a custom domain.

Steps:
1. Go to [https://dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages → Connect to Git**.
2. Select your GitHub repository and configure:
   - **Framework preset:** `Vite`
   - **Root directory:** `/` (repo root)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Under **Settings → Environment variables** (Production & Preview):
   - Add **`API_BACKEND_URL`** = `https://hajri-api.onrender.com` *(your real Render URL, no trailing slash)*
   - Leave **`VITE_API_BASE_URL`** empty (or omit it).
   - *(Never put database URLs or secrets in Cloudflare Pages `VITE_*` variables.)*
4. Deploy and copy your Cloudflare Pages URL (e.g. `https://hajri.pages.dev`).
5. Make sure `CORS_ORIGIN` on Render matches that exact URL (no trailing slash). If you add a custom domain later, include both comma-separated in `CORS_ORIGIN`.

---

## 7. Verify Live Application

Test these end-to-end flows on your live Cloudflare Pages URL:
1. Contractor registration and login.
2. Refresh any route directly (e.g. `/dashboard`, `/attendance`, `/workers`) — session stays active and routes load without 404.
3. Add / edit / deactivate a worker, create a site location, assign worker to site.
4. Mark daily attendance (`Present`, `Half day`, `Absent`) and verify duplicate prevention (`PUT` updates; `POST /api/attendance` returns `409`).
5. Change a worker's daily wage — confirm past attendance keeps its historical wage snapshot.
6. Record `Payment`, `Advance`, `Bonus`, and `Deduction` — verify balance equals `opening + carried + wages + bonus − payment − advance − deduction`.
7. Sign out and log in via **Worker login**:
   - Worker lands only on `/me` (read-only).
   - Worker cannot open contractor routes or call write endpoints (`403`).
8. Verify a second contractor account cannot see the first contractor's workers or records.

---

## 8. Optional: Migrate Existing Data from Supabase (Non-Destructive)

Do **not** delete your Supabase project until everything in Neon is live and verified!

1. Export each table into JSON files under `backend\supabase-export\`: `contractors.json`, `workers.json`, `locations.json`, `work_assignments.json`, `attendance.json`, `transactions.json`.
2. Run the idempotent importer:
   ```powershell
   cd backend
   $env:IMPORT_DIR = ".\supabase-export"
   $env:TEMP_PASSWORD = "ChangeMeImmediately123!"
   npm run import:supabase
   ```
3. Verify row counts and worker balances match Supabase, then change passwords immediately.

---

## 9. Backup & Restore Neon Database (Windows PowerShell)

**Backup:**
```powershell
$env:PGSSLMODE = "require"
pg_dump "postgresql://USER:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require" --format=custom --file="hajri-backup-$(Get-Date -Format 'yyyy-MM-dd').dump"
```

**Restore (into a fresh/empty database):**
```powershell
$env:PGSSLMODE = "require"
pg_restore --no-owner --no-privileges --dbname="postgresql://USER:PASSWORD@ep-new.region.aws.neon.tech/neondb?sslmode=require" "hajri-backup-2026-12-24.dump"
```

Store `.dump` backups securely outside your Git repository.

---

## 10. Legacy Files (Keep Until Verified)

These legacy files remain in the repository untouched until Neon + Render + Cloudflare Pages is verified in production:
- `src/integrations/supabase/`, `src/lib/workers.functions.ts`, `src/lib/supabase-env.ts`, `src/lib/lovable-error-reporting.ts`, `src/lib/workflows/`, `src/routes/api/`, `src/server.ts`, `src/start.ts`
- `supabase/`, `drizzle/`, `drizzle.config.ts`, `.lovable/`, `vercel.json`
