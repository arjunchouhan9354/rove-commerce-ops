# Rove Commerce Ops

One admin app for a multi-channel seller: **products, inventory, orders, marketplace listings (Amazon, Walmart, Shopify, eBay, Best Buy) and customer support**, with live updates, a dashboard and role-based access.

|                        |                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Live app**           | https://rove-commerce-ops.vercel.app (free tiers: the first load can take up to a minute while the API wakes up) |
| **API docs (Swagger)** | https://rove-api-8u18.onrender.com/api/docs · locally http://localhost:4000/api/docs                             |
| **Demo logins**        | password `Demo@1234` for all: `admin@` · `manager@` · `warehouse@` · `support@` · `viewer@demo.rove.dev`         |

- [Architecture](docs/architecture.md): diagrams of the system, a request, login, jobs and live updates
- [Database](docs/er-diagram.md): ER diagram, design notes, indexes
- [Decision log](docs/decisions.md): 27 decisions, each with the reason and the trade-off

## What it does

| Module                       | Highlights                                                                                                                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Auth & users**             | 15-minute access token in memory + rotating refresh cookie with reuse detection; "my sessions" and log out everywhere; five roles, one permission table                                                                                  |
| **Products**                 | Products with variants (the SKU is the sellable unit), categories, images (type checked from the bytes), draft/active/archived                                                                                                           |
| **Inventory**                | Stock per variant per warehouse; adjustments with reasons, transfers, thresholds; every change in a ledger; low-stock alerts. Overselling is impossible: each change is one conditional `UPDATE`, backed by database `CHECK` constraints |
| **Orders**                   | Manual and marketplace orders; a state machine (pending → confirmed → packed → shipped → delivered, or cancelled); confirming reserves stock all-or-nothing; optimistic locking (409 if someone else changed it)                         |
| **Marketplaces**             | Listings with price overrides and stock buffers; background sync with retries and clear failures; idempotent order import; a run history                                                                                                 |
| **Support**                  | Tickets with SLA deadlines from the priority, breach alerts, a conversation with internal notes, private attachments via 5-minute links                                                                                                  |
| **Dashboard & search**       | KPIs vs the previous period, revenue charts, "needs attention" tiles; Ctrl+K search across products, orders and customers                                                                                                                |
| **Live updates**             | A change anywhere (another user, a background job) refreshes open pages within a second, over Server-Sent Events                                                                                                                         |
| **Notifications & activity** | Per-user notifications; the audit log as an activity feed                                                                                                                                                                                |

### Roles

| Permission                                                   | Admin | Manager | Warehouse | Support | Viewer |
| ------------------------------------------------------------ | :---: | :-----: | :-------: | :-----: | :----: |
| Dashboard, products, orders (read)                           |   ✓   |    ✓    |     ✓     |    ✓    |   ✓    |
| Edit products, create/confirm/cancel orders, manage listings |   ✓   |    ✓    |           |         |        |
| Stock (read / change), pack and ship orders                  |   ✓   |    ✓    |     ✓     |         |  read  |
| Support tickets                                              |   ✓   |    ✓    |           |    ✓    |        |
| Activity feed                                                |   ✓   |    ✓    |           |         |        |
| Users                                                        |   ✓   |         |           |         |        |

The rules live in one table (`apps/api/src/modules/auth/permissions.ts`); routes check permissions, never role names. The web app uses the same list to hide buttons and pages, but the API checks every request.

## Run it locally

Needs **Node.js 24+** (developed on 26, see `.nvmrc`) and a **PostgreSQL** database (a free [Neon](https://neon.tech) project works; use a second database for tests).

```bash
npm install
cp apps/api/.env.example apps/api/.env          # fill in DATABASE_URL, DIRECT_URL, JWT_ACCESS_SECRET
cp apps/web/.env.example apps/web/.env.local
npm run db:generate -w apps/api                 # Prisma client
npm run db:deploy -w apps/api                   # create the tables
npm run db:seed -w apps/api                     # demo data (empties the database first)
npm run dev:api                                 # http://localhost:4000/api/health
npm run dev:web                                 # http://localhost:3000
```

Every setting is explained in [`apps/api/.env.example`](apps/api/.env.example). Without `REDIS_URL` the queue, live events and cache run in-process, which is fine for one local process. File uploads go to `apps/api/uploads` unless `STORAGE_DRIVER=s3`.

### Scripts (from the repo root)

| Command                                                 | Does                                                                                                                                                      |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev:api` / `npm run dev:web`                   | Run the API / web app with reload                                                                                                                         |
| `npm test`                                              | API unit + integration tests (needs `TEST_DATABASE_URL` and `TEST_DIRECT_URL`)                                                                            |
| `npm run test:e2e`                                      | Playwright: migrates and seeds the test database, starts both apps on their own ports, runs a browser (first time: `npm run install-browser -w apps/e2e`) |
| `npm run typecheck` · `npm run lint` · `npm run format` | Checks                                                                                                                                                    |
| `npm run build`                                         | Production builds of both apps                                                                                                                            |
| `npm run db:seed -w apps/api`                           | Reset the demo data                                                                                                                                       |

## Architecture in one minute

```
Browser ──► Next.js (Vercel) ──/api/*──► Express API (Render) ──► Postgres (Neon)
                                              │  ├─► Redis: job queue (BullMQ), live-event pub/sub, dashboard cache
                                              │  └─► Object storage (S3): public images, private attachments
                                              └── job worker: marketplace sync, order import, SLA checks
```

- **Monorepo** with npm workspaces: `apps/api`, `apps/web`, `apps/e2e`.
- **Every API module has the same shape:** `routes → controller → service → Prisma`. Routes wire permissions, controllers validate with Zod and send JSON, services hold the business rules and transactions. Read one module and you can read them all.
- **One Zod schema per input** gives validation, TypeScript types and the Swagger docs.
- **Infrastructure behind small interfaces** (`FileStorage`, `JobQueue`, `EventBus`, `Cache`, `MarketplaceAdapter`), each with a production and a local version, so tests and local development need nothing but Postgres.

Details and diagrams: [docs/architecture.md](docs/architecture.md).

## Key decisions and trade-offs

The full log, with the reasoning, is in [docs/decisions.md](docs/decisions.md). The ones that shape the system:

| Decision                                                                                                | Why                                                                                                  | Trade-off                                                                                                 |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Express + TypeScript**, not NestJS                                                                    | Explicit and easy to read in 3 days; the layering is a convention, not a framework                   | Less structure is enforced; consistency depends on discipline (same four files per module)                |
| **Stock changes as one conditional `UPDATE`** (`WHERE on_hand - reserved >= qty`) + `CHECK` constraints | No read-then-write race, no row locks held across code; the database itself refuses overselling      | Multi-line orders need care: rows are reserved in a fixed order inside one transaction to avoid deadlocks |
| **Optimistic locking on orders** (`version`)                                                            | Two people acting on one order: the second gets a clear 409 instead of silently overwriting          | The UI must refetch and let the user retry                                                                |
| **Access token in memory + rotating httpOnly refresh cookie**                                           | XSS can't read a long-lived token; a stolen refresh token is detected on reuse                       | Every page load does one refresh call; two tabs refreshing at once needed a 10-second grace window        |
| **Server-Sent Events, not WebSockets**                                                                  | Updates only go server → browser; plain HTTP through the same auth and proxy                         | One open connection per tab; read with `fetch` because `EventSource` can't send a header                  |
| **Events carry no data**, only `{type, id}`                                                             | The browser refetches through the normal API, so permissions always apply and nothing stale is shown | One extra request per change on screen                                                                    |
| **Mock marketplace adapters** behind one interface                                                      | No seller accounts; the sync, retry, failure and idempotency logic is real and tested                | Real APIs add auth, rate limits and webhooks, one adapter file each                                       |
| **Dashboard aggregated in SQL, cached 60 s, cleared by events**                                         | Live numbers without recomputing on every view                                                       | A Redis round-trip; the cache is cleared broadly (any change), simple over precise                        |
| **Prisma** (pinned 7.10.1)                                                                              | Typed queries, migrations, readable schema                                                           | Raw SQL for aggregates and conditional updates (tagged templates, still parameterised)                    |
| **Neon pooled URL for the app, direct URL for migrations**                                              | The pooler can't hold Prisma's migration lock                                                        | Two URLs to configure                                                                                     |

## Assumptions

- One company, three warehouses, five marketplaces, USD only.
- Money is stored as **integer cents**, never floats.
- A product has one or more **variants**; the variant (SKU) is what we stock, price and sell.
- An order **reserves** stock when confirmed and **uses it up** when shipped; cancelling releases it.
- Marketplace orders arrive through a background import (mocked), and are deduplicated by their marketplace order id.
- Users are created by an admin (no sign-up or password reset); notifications are in-app only.

**Out of scope, on purpose:** real marketplace APIs, payments, shipping labels, tax, email/SMS, multi-tenant, multi-currency.

## Security

| Risk                  | What the app does                                                                                                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Broken access control | A permission check on every route; tests assert the 403s per role; the UI gate is for display only                                                                                        |
| Authentication        | bcrypt; 15-minute access tokens; refresh rotation with reuse detection; login rate limit per IP + email; deactivating a user ends their sessions                                          |
| Injection             | Prisma parameterises everything; raw SQL only via tagged templates; search input escapes `LIKE` wildcards                                                                                 |
| Bad input             | Zod on body, query and params; unknown fields rejected; 100 kb JSON limit                                                                                                                 |
| XSS / CSRF            | React escaping, Helmet headers, token not in storage; the refresh cookie is `SameSite=Lax` and scoped to `/api/v1/auth`, other calls need the `Authorization` header                      |
| Files                 | Type from magic bytes, size limits, random names, private bucket for attachments behind permission-checked 5-minute links, served as downloads in a sandbox                               |
| Secrets & logs        | Passwords and refresh tokens stored only as hashes; settings validated at startup; structured logs with request ids; no stack traces in responses; an audit log of every important change |

## Performance

- Pagination everywhere (cursor paging for feeds that only grow); only needed columns selected; indexes for every common filter, trigram indexes for search (see [er-diagram.md](docs/er-diagram.md#indexes)).
- Slow work never runs in a request: marketplace sync, order import and SLA checks are background jobs with retries.
- Dashboard numbers are computed by Postgres in parallel queries and cached; the browser only refetches what an event made stale.
- Frontend: per-route code splitting, the chart library loaded only on the dashboard, TanStack Query caching, debounced search, skeletons.

## Testing

| Level                                           | Count                   | Covers                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit (Vitest)                                   | part of `npm test`      | Permissions, order state machine, pricing (buffer, overrides), SLA, stock rules, tokens, file types                                                                                                                                                                                                  |
| Integration (Vitest + Supertest, real Postgres) | 210+ together with unit | Every module over HTTP: auth rotation and reuse, 403s per role, **two orders racing for the last unit**, transfers, 409 on stale versions, idempotent imports, scripted marketplace failures and retries, private files and signed links, live events after commit, every documented endpoint exists |
| End-to-end (Playwright)                         | 7                       | Login → dashboard, wrong password, logged-out redirect, create a product, confirm → pack → ship an order, receive stock, viewer sees no edit buttons                                                                                                                                                 |

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs typecheck, lint, unit + integration tests and both builds, and a separate end-to-end job, with Postgres and Redis service containers.

## Deployment

| Part             | Where                                     | Notes                                                                                                                                   |
| ---------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Web              | Vercel (Root Directory `apps/web`)        | Set `API_URL` to the API's URL **before** the first build (the `/api/*` rewrite is built in)                                            |
| API + job worker | Render, from [`render.yaml`](render.yaml) | Migrations run on deploy; `JWT_ACCESS_SECRET` is generated; set `DATABASE_URL`, `DIRECT_URL`, `CORS_ORIGINS`, `REDIS_URL`, S3 variables |
| Database         | Neon Postgres                             | Pooled URL for the app, direct URL for migrations                                                                                       |
| Redis            | Render Key Value / Upstash                | Required in production (the API refuses to start without it)                                                                            |
| Files            | Neon Object Storage                       | `rove-products` (public), `rove-attachments` (private)                                                                                  |

**Free-tier notes:** Render's free web service sleeps after 15 minutes idle, so the first request can take ~50 s (the web app shows "Connecting"). Neon's free compute also suspends when idle and wakes in a second or two. The job worker runs inside the API process to stay within one free service; at scale it would be a separate worker service (`RUN_WORKER=false` on the API).

## What I'd do next

1. **Real marketplace adapters** (Amazon SP-API first) with webhooks instead of polling for orders.
2. **Split the worker** into its own service and add a dead-letter view for jobs that failed for good.
3. **Partial shipments and returns** (RMA) on orders, and purchase orders for receiving stock.
4. **Finer cache invalidation** for the dashboard, and materialised daily aggregates once order volume grows.
5. **Observability:** OpenTelemetry traces across API, jobs and database, alerts on SLA breaches and sync failure rates.
6. Password reset and 2FA for admins.
