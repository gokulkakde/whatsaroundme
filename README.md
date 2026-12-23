# Localo — Nagpur Hyperlocal Community Discovery Platform

This is a working pilot of a hyperlocal community discovery platform built with **Next.js (App Router)**, **React 19**, **TypeScript**, **PostgreSQL**, **Drizzle ORM**, **Tailwind CSS**, and **Leaflet**.

> **Note:** The initial seeded listings are synthetic demo records. Never direct people to a meal or medical camp on the strength of a demo record.

---

## Upgrading an existing pilot

Start PostgreSQL and back it up before upgrading. For the included Docker setup, resume Docker Desktop if paused and run `docker compose up -d`. Stop the old app during the upgrade and run these commands from the project directory.

**Registration change** — The upgrade removes previous free QR passes and assigns numbered seats to capacity-limited free registrations. It moves paid bookings to Pending when the event has yet to end, the holder has yet to check in and there is no transaction ID. This releases those seats. Review affected bookings and inform their holders before upgrading a live installation. Historical rows without timestamps receive the upgrade time.

```bash
npm ci
npm run db:upgrade
npm run db:seed:categories
npm run dev
```

For a fresh database, use the setup below with `npm run db:push`. Category-only seeding adds the starter set and leaves existing settings intact. See [pilot operations](docs/PILOT.md) for configuration, privacy and release checks.

## Passes and entry

Open [Passes](http://localhost:3030/?view=passes) or choose **View pass** from a confirmed booking. The wallet separates upcoming, pending and past bookings. [Preview a sample pass](docs/sample-pass.png).

- Free walk-ins require no booking. Limited free bookings show seat numbers in My Activity. A verified paid booking issues one unique entry QR for the entire party. Holders can print the pass, download a PNG or open directions to the venue pin.
- During an event, open **My listings → Participants** to scan the entry code or look up the ID. Confirm the holder and group size before checking in. The app checks the live booking and allows one check-in per party.
- Paid registrations use [Razorpay Checkout and Route](docs/PAYMENTS.md). Online sales stay off until the server has credentials and an organizer mapping. Walk-in fees are collected at the venue.

## Prerequisites (on any PC)

- **Node.js 22+** (includes `npm`) — https://nodejs.org
- **PostgreSQL 16+** — choose **one** option below:
  - **Option A (Easiest):** Docker Desktop (uses the included `docker-compose.yml`)
  - **Option B:** Local PostgreSQL 16+ installation
  - **Option C:** A free cloud PostgreSQL database (e.g. Neon or Supabase)

---

## Quick Start (Step-by-step on any computer)

### 1. Copy the project and install dependencies

Open a terminal inside the project folder and run:

```bash
npm ci
```

*(If `package-lock.json` is not present or you changed `package.json`, run `npm install` instead.)*

### 2. Start PostgreSQL

**Option A — Using Docker (recommended, works identically on Windows, macOS & Linux):**

```bash
docker compose up -d
```

Wait a few seconds for PostgreSQL to become healthy. Its connection string is:

```env
DATABASE_URL=postgresql://localo:localo_dev_password@localhost:5432/pilot
```

**Option B — Local PostgreSQL:**

Create a database named `pilot` and note your username and password.

```env
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/pilot
```

**Option C — Cloud PostgreSQL (Neon / Supabase):**

Create a project and copy its PostgreSQL connection string (`postgresql://...?sslmode=require`).

### 3. Configure environment variables

Copy `.env.example` to `.env`:

- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```
- **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```

Edit `.env` and set `DATABASE_URL` to match the option you chose in Step 2.

### 4. Push the database schema

```bash
npm run db:push
```

### 5. Seed the database

- **For local demo/testing (categories + 12 sample Nagpur listings):**
  ```bash
  npm run db:seed
  ```
  *(Re-running `db:seed` is safe — it will not duplicate existing sample listings.)*

- **For a public/production database (categories only, no demo events):**
  ```bash
  npm run db:seed:categories
  ```

### 6. Start the development server

```bash
npm run dev
```

Open **http://localhost:3030** in your browser.

Health check endpoint: **http://localhost:3030/api/health** (should return `{"ok":true}`).

---

## Running a Production Build

```bash
npm run build
npm run start
```

> **Important:** A production build requires a Node.js server, PostgreSQL, and **HTTPS** in deployment because session cookies set `Secure` when `NODE_ENV=production`. (Modern Chrome allows `Secure` cookies on `http://localhost`, but Safari or plain HTTP LAN IPs will drop them.)

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start dev server on `http://localhost:3030` |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server on `http://localhost:3030` |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Generate Next.js route types and run `tsc --noEmit` |
| `npm run db:push` | Initialize a fresh database with Drizzle and the SQL upgrades |
| `npm run db:upgrade` | Apply the transactional SQL upgrades to an existing pilot |
| `npm run alerts` | Generate reminders and dispatch queued opt-in notifications |
| `npm run covers:migrate` | Move database covers to configured object storage |
| `npm run covers:cleanup` | Count unreferenced covers older than 30 days |
| `npm run db:seed` | Seed categories + 12 sample Nagpur events |
| `npm run db:seed:categories` | Seed categories only (production-safe) |
| `npm run test:unit` | Run unit tests (`src/features/local.test.ts`) |
| `npm run test:pilot` | Run API integration tests (needs server on `:3030` + test DB) |
| `npm run test:browser` | Run Playwright smoke test (needs server on `:3030` + seeded DB) |

---

## Testing the Workflow

1. **Browse & filter:** Use Free / Today / This weekend quick filters, full Filters dialog, locality selector, or browser location. Distances are great-circle estimates, not travel routes. Switch to **Map View** to click venue pins (requires internet for OpenStreetMap tiles).
2. **Member account:** Create an account to bookmark events, register for capped events, submit a new event with a pinned venue, or report inaccurate listings.
3. **Admin / reviewer account:** Register a separate account first, confirm its ownership out of band, then grant admin rights from the terminal:
   ```bash
   npx tsx src/db/admin.ts reviewer@example.org
   ```
   To revoke admin rights later:
   ```bash
   npx tsx src/db/admin.ts reviewer@example.org revoke
   ```
   Reload the app → Profile → **Admin review** to approve/reject pending events and resolve reports.
4. **Organizers:** Open **My listings** to view registered participants, update live Bhandara meal serving status, or cancel an event.

---

## Running Browser Smoke Tests on Windows / macOS

On Linux CI, `npm run test:browser` uses `@sparticuz/chromium`. On Windows or macOS, it falls back to Playwright's Chromium — install it once if needed:

```bash
npx playwright install chromium
```

Then with the app running on `http://localhost:3030` against a freshly seeded database:

```bash
npm run test:browser
```

---

## Test isolation

Use a dedicated local database with fresh sample listings for the integration and browser suites. Export `DATABASE_URL` into the shell and start a production build on port 3030 with the same database. Leave live delivery and storage credentials unset. The signed-in tests create temporary accounts, grant a temporary reviewer role, upload a sample and remove fixtures. To use an existing browser, set `CHROMIUM_PATH` to its executable.

```bash
npm run test:unit
npm run test:pilot
npm run test:browser
npm run test:journeys
npm run test:a11y
npm run test:load
npm run test:providers
npm run test:payments
npm run test:recovery
```

## Project Structure

- `src/app/` — Next.js App Router pages, layout, global CSS, and API routes (`/api/health`, `/api/v1`)
- `src/db/` — Lazy PostgreSQL connection (`index.ts`), Drizzle schema (`schema.ts`), seed script (`seed.ts`), and admin CLI (`admin.ts`)
- `src/features/` — Shared geography/time helpers (`local.ts`), backend command/feed service (`service.ts`), Leaflet map (`map.tsx`), and event submission form (`submit.tsx`)
- `public/` — Hero artwork (`city.jpg`), category sprite sheet (`icons.svg`), and event cover images (`0.jpg`–`7.svg`)
- `docs/PILOT.md` — Architecture notes, HTTP contract, and remaining launch gates
- `tests/` — Integration (`pilot.ts`) and Playwright browser smoke test (`browser.mjs`)
