# Hajri Deployment Guide — Vercel + Render + Neon PostgreSQL

This guide walks you through deploying Hajri **without Supabase** using:
- **Database:** Neon Free PostgreSQL (via Prisma ORM)
- **Backend:** Node.js + Express + TypeScript on Render Free Web Service
- **Frontend:** React + TypeScript + Vite SPA on Vercel

> [!IMPORTANT]
> **Check Free-Tier Limits Before Going Live (Dec 2026)**
> - **Vercel Hobby (Free):** **Personal, non-commercial use only.** Real contracting business / revenue / client usage requires Vercel **Pro** (\$20/mo/seat) or a static host that allows commercial use. Quotas: 100 GB/mo Fast Data Transfer, 1M CDN requests/mo, hard cap pauses projects when exceeded.
> - **Render Free Web Service:** Spins down after **15 minutes** of inactivity; **~1 minute cold start** on next request; **750 free instance hours/mo** per workspace (shared across all free services); ephemeral filesystem (no local uploads). *Note: Render Free Postgres expires after 30 days, which is why we use Neon.*
> - **Neon Free PostgreSQL:** **1 GB storage** per project (20 GB across account), **100 CU-hours/mo** per project, mandatory **scale-to-zero after 5 min** inactivity, **5 GB/mo** public egress, built-in pooling (up to 10,000 pooled connections), and only **6-hour** point-in-time restore history. Always keep manual `pg_dump` backups!

---

## 1. Create a Neon PostgreSQL Database

1. Sign up at [https://neon.tech](https://neon.tech) and create a new project (choose a region close to your users, e.g. Singapore/Mumbai if available, or nearest AWS region).
2. Open your project **Dashboard → Connection Details**.
3. Copy **both** connection strings (select **Prisma** or **Connection string**):
   - **Pooled connection string** (hostname contains `-pooler`): used for `DATABASE_URL`
   - **Direct connection string** (hostname does **not** contain `-pooler`): used for `DIRECT_URL` (Prisma migrations)
4. Ensure both include `sslmode=require`, and add `&pgbouncer=true&connection_limit=5` to `DATABASE_URL` so the free tier never opens too many connections:
   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require&pgbouncer=true&connection_limit=5"
   DIRECT_URL="postgresql://USER:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require"
   ```

---

## 2. Configure & Test Backend Locally (Windows PowerShell)

```powershell
cd backend
Copy-Item .env.example .env
# Edit backend\.env with your real Neon DATABASE_URL, DIRECT_URL, and a strong random JWT_SECRET.
```

Generate a strong random `JWT_SECRET` in PowerShell:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
```

Install dependencies, generate Prisma Client, run the initial migration, test, and build:

```powershell
npm install
npx prisma generate
npx prisma migrate dev --name init
npm test
npm run build
npm run dev
```

Verify health checks in a second PowerShell window:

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

---

## 4. Deploy Backend on Render (Free Web Service)

1. Push this repository to GitHub (make sure **no** `.env` or `.env.local` files are committed).
2. Go to [https://dashboard.render.com](https://dashboard.render.com) → **New + → Web Service**.
3. Connect your GitHub repo and configure:
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Instance Type:** `Free`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
4. Add these **Environment Variables** in Render:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Your Neon **pooled** URL (`...-pooler...?sslmode=require&pgbouncer=true&connection_limit=5`) |
| `DIRECT_URL` | Your Neon **direct** URL (`...?sslmode=require`) |
| `JWT_SECRET` | Strong random secret (≥ 32 characters) |
| `JWT_EXPIRES_IN` | `7d` |
| `CORS_ORIGIN` | Your Vercel URL (e.g. `https://your-app.vercel.app`, no trailing slash) |
| `COOKIE_SAMESITE` | `lax` *(recommended when using Vercel `/api` rewrite below)* or `none` *(direct cross-origin)* |
| `COOKIE_SECURE` | `true` |
| `ADMIN_CLEANUP_KEY` | Optional strong secret for `POST /api/admin/cleanup` |

5. Deploy and note your Render URL, e.g. `https://hajri-api.onrender.com`.
6. Verify your live backend (first request after sleep may take ~1 minute):
   ```powershell
   Invoke-RestMethod https://hajri-api.onrender.com/health
   Invoke-RestMethod https://hajri-api.onrender.com/health/db
   ```

---

## 5. Run Prisma Migrations in Production

From `backend/` on your computer (Windows PowerShell), set your Neon URLs temporarily and run `prisma migrate deploy`:

```powershell
cd backend
$env:DATABASE_URL = "postgresql://USER:PASSWORD@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require&pgbouncer=true&connection_limit=5"
$env:DIRECT_URL = "postgresql://USER:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require"
npx prisma migrate deploy
```

`prisma migrate deploy` is safe and idempotent — it applies only pending migrations and never drops existing data.

---

## 6. Deploy Frontend on Vercel

1. Go to [https://vercel.com/new](https://vercel.com/new) and import your GitHub repo.
2. Configure project settings:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `.` (repo root)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. **Recommended First-Party Cookie Setup (immune to browser third-party cookie blocking):**
   Update `vercel.json` to proxy `/api/*` to your Render backend **before** the SPA catch-all rewrite, and leave `VITE_API_BASE_URL` empty:
   ```json
   {
     "rewrites": [
       { "source": "/api/:path*", "destination": "https://hajri-api.onrender.com/api/:path*" },
       { "source": "/health/:path*", "destination": "https://hajri-api.onrender.com/health/:path*" },
       { "source": "/(.*)", "destination": "/index.html" }
     ]
   }
   ```
   With this proxy, set `COOKIE_SAMESITE=lax` on Render.
4. **Alternative Direct Cross-Origin Setup:**
   Set `VITE_API_BASE_URL=https://hajri-api.onrender.com` in Vercel Environment Variables, set `CORS_ORIGIN=https://your-app.vercel.app` and `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true` on Render.
   *(Note: Safari and strict privacy browsers may block cross-site cookies between `*.vercel.app` and `*.onrender.com`, so the Vercel rewrite proxy above is strongly recommended.)*
5. Redeploy Vercel after any environment variable change.

---

## 7. Verify Live Application

Test these end-to-end flows on your live Vercel URL:
1. Contractor registration (`Create contractor account`) and login (`Contractor login`).
2. Refresh the page — session stays active and data persists from Neon.
3. Add / edit / deactivate a worker, create a site location, assign worker to site.
4. Mark daily attendance (`Present`, `Half day`, `Absent`), verify duplicate prevention (`PUT` updates instead of duplicating; `POST /api/attendance` returns `409`).
5. Change a worker's daily wage — confirm past marked attendance keeps the old wage snapshot.
6. Record a `Payment`, `Advance`, `Bonus`, and `Deduction` — verify balance matches `opening + carried + wages + bonus − payment − advance − deduction`.
7. Sign out and log in via **Worker login** with the worker's username/password:
   - Worker lands only on `/me` (tabs: **Available balance**, **Attendance**, **History**).
   - Worker cannot open `/dashboard`, `/workers`, etc.
   - Worker cannot modify any data (API rejects with `403`).
8. Verify a second contractor account cannot see the first contractor's workers or records.

---

## 8. Optional: Migrate Existing Data from Supabase (Non-Destructive)

Do **not** delete your Supabase project until everything in Neon is verified!

1. Export each table from Supabase Table Editor (or via `psql`/`pg_dump`) into JSON files inside `backend\supabase-export\`:
   - `contractors.json`
   - `workers.json`
   - `locations.json`
   - `work_assignments.json`
   - `attendance.json`
   - `transactions.json`
2. Run the idempotent importer:
   ```powershell
   cd backend
   $env:IMPORT_DIR = ".\supabase-export"
   $env:TEMP_PASSWORD = "ChangeMeImmediately123!"
   npm run import:supabase
   ```
3. Verify row counts and worker balances match Supabase.
4. Log in with `TEMP_PASSWORD` and change passwords immediately (contractors via `/reset-password` or API; workers via contractor's `/workers/:id` screen).

---

## 9. Backup & Restore Neon Database (Windows PowerShell)

Because Neon Free only provides a **6-hour** restore window, run regular backups with PostgreSQL's `pg_dump`:

**Backup:**

```powershell
$env:PGSSLMODE = "require"
pg_dump "postgresql://USER:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require" --format=custom --file="hajri-backup-$(Get-Date -Format 'yyyy-MM-dd').dump"
```

**Restore (into a fresh/empty Neon database):**

```powershell
$env:PGSSLMODE = "require"
pg_restore --no-owner --no-privileges --dbname="postgresql://USER:PASSWORD@ep-new.region.aws.neon.tech/neondb?sslmode=require" "hajri-backup-2026-12-23.dump"
```

Store backup `.dump` files securely outside your git repository.

---

## 10. Optional: Remove Legacy Files After Verification

Once your Neon + Render + Vercel deployment is live and verified, you can safely delete the legacy Supabase/Lovable files (none were deleted automatically):
- `src/integrations/supabase/`
- `src/lib/workers.functions.ts`
- `src/lib/supabase-env.ts`
- `src/lib/lovable-error-reporting.ts`
- `src/lib/workflows/`
- `src/routes/api/`
- `src/server.ts`, `src/start.ts`
- `supabase/`, `drizzle/`, `drizzle.config.ts`, `.lovable/`
