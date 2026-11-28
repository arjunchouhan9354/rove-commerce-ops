# Decision log

What was decided, why, and what changed along the way. The README's "Decisions and trade-offs" section is written from this file.

## 1. Express instead of NestJS

The brief prefers NestJS but accepts Express with a layered architecture. I chose Express 5 so I can own and explain every layer within the deadline. Every module has the same four parts (routes → controller → service → Prisma), which map one-to-one to a NestJS module, controller and provider if the team wants to move later.

## 2. TypeScript on the backend too

The brief only requires TypeScript on the frontend. The backend uses strict TypeScript as well: the Prisma client is fully typed, and both apps share one language.

## 3. One origin for the browser: Next.js forwards `/api/*` to the API

The browser only talks to the web app's own domain, and Next.js rewrites `/api/*` to the Express API.

- The refresh-token cookie is a first-party cookie, so browsers that block third-party cookies still work.
- No CORS preflight on every request.

**Found while setting it up:** Next.js reads the rewrite target at **build** time, so `API_URL` must be set in Vercel before the build runs, not only at runtime.

## 4. Next.js caching features turned off

This Next.js version turns on `cacheComponents` and `partialPrefetching` by default. They pre-render static page shells. Every page here is behind a login and shows per-user data fetched in the browser, so they bring no benefit and only add concepts. They are off.

## 5. Prisma 7.10.1, pinned exactly

When this project started, npm's `latest` tag for the `prisma` CLI pointed at an 8.0 release candidate while `@prisma/client` and `@prisma/adapter-pg` were on 7.10.1. A CLI and client from different major versions can generate incompatible code, so all three are pinned to 7.10.1.

## 6. Logs and request IDs

Every request gets an ID (or keeps a safe one sent by a proxy). It's returned in the `X-Request-Id` header and included in every log line, and 500 responses include it, so a user's error report can be matched to the exact log lines. Authorization headers and cookies are redacted from logs.

## 7. Two database URLs: pooled for the app, direct for migrations

The app connects through Neon's connection pooler (many short requests share a few database connections). **Found while setting it up:** `prisma migrate` hung on the pooled URL, because migrations hold a database lock for the whole run and the pooler hands connections around between statements. Migrations now use `DIRECT_URL` (the same database without `-pooler`).

## 8. Database rules the database itself enforces

Prisma's schema language can't describe CHECK constraints or trigram indexes, so the first migration adds them in plain SQL:

- `0 <= reserved <= on_hand` on stock rows, a positive quantity on order lines, a non-negative price. The services check these rules too; the constraints are a safety net if a bug slips through.
- `pg_trgm` GIN indexes for global search (`ILIKE '%cam%'` on names, SKUs, emails and order numbers).

Tables and columns are mapped to snake_case (`@@map` / `@map`), so the few raw SQL queries read like normal SQL.

## 9. Seed data that is consistent, not just random

The seed script resets the database and generates a believable business from a fixed random seed:

- Stock reservations equal the quantities on confirmed and packed orders.
- The stock ledger adds up: opening count + shipments = today's on-hand, for every row.
- Orders progress through the workflow according to their age, with matching status history and audit entries.

**Changed after the first run:** 18 of 25 support tickets came out SLA-breached, which no real team would accept. Older tickets are now mostly resolved, most of them inside their SLA.

## 10. Authentication: short access token in memory, rotating refresh token in a cookie

- **Access token:** a 15-minute JWT (HS256, algorithm pinned), kept only in a JavaScript variable. Not in localStorage, so an XSS bug can't read a long-lived token.
- **Refresh token:** `<sessionId>.<random secret>` in an `httpOnly`, `SameSite=Lax` cookie limited to `/api/v1/auth`. Only a SHA-256 hash of the secret is stored. SHA-256 is enough because the secret is 32 random bytes; passwords use bcrypt because people pick weak ones.
- **Rotation with reuse detection:** every refresh replaces the token. If an already-replaced token comes back, someone may have copied it, so the whole session is ended and an audit entry is written.
- **Found while designing it:** with plain rotation, two browser tabs refreshing at the same moment would look exactly like theft, and the user would be logged out for no reason. The session keeps the previous token's hash for 10 seconds; a match inside that window gets `409 REFRESH_IN_PROGRESS` and the browser simply retries (the other tab's new cookie is already shared). The rotation itself is a conditional update (`WHERE hash = current`), so two simultaneous refreshes can't both succeed.
- **Trade-off:** access tokens aren't checked against the database on every request (faster, simpler). A revoked session or deactivated user keeps API access for at most 15 minutes, until the access token expires.
- **Login protection:** the same response and timing for "unknown email" and "wrong password" (a dummy bcrypt check), and a rate limit that counts only failed attempts per IP + email. The limiter's counters are in memory for now; they move to Redis with the background jobs, so they're shared across API instances.

## 11. Permissions, not role names, in the routes

`permissions.ts` is one table: permission → roles. Routes ask `requirePermission("orders:fulfil")`, never "is this a WAREHOUSE user". The login response includes the caller's permission list, and the web app uses it only to hide menu items and buttons. The API checks every request regardless.

## 12. Frontend auth guard is for display only

The refresh cookie is sent only to `/api/v1/auth`, so the Next.js server can't see whether a page visitor is logged in. Pages behind login are client components inside one `(app)` layout: on load it restores the session with one refresh call, shows a spinner meanwhile, and sends anonymous visitors to `/login`. That's enough because the protection that matters, the data, is enforced by the API.

## 13. UI kit

shadcn/ui components (they're copied into the repo, so they're ours to read and change) on top of Base UI, with Tailwind. Filters and role pickers use a styled native `<select>`: accessible, works on phones, and simpler than a custom dropdown. TanStack Query handles caching, loading and error states, and keeps the previous page visible while the next one loads.

## 14. File storage behind one interface, and file types checked by their bytes

- `FileStorage` has two versions: a local folder (development and tests) and S3 (production: Neon Object Storage, using the standard AWS SDK). `STORAGE_DRIVER` picks one. Tested against the real Neon bucket: upload, public read with long-cache headers, delete.
- Product images go to a **public** bucket (`rove-products`) so browsers load them directly and cache them forever: every upload gets a new random key, so a URL never changes meaning.
- Uploads go through the API (`multer`, kept in memory, max 5 MB), so one place checks them. The type is decided from the file's first bytes (PNG/JPEG/WebP "magic numbers"), not from the name or the Content-Type the browser sends, which a client can fake. The permission check runs before the upload is even read.

## 15. Product rules worth knowing

- A product and all its variants are created in one transaction: a duplicate SKU in the middle saves nothing.
- A variant that has orders can't be deleted (it would break order history); archiving the product is the way out. A product always keeps at least one variant.
- A base price change marks the variant's marketplace listings `PENDING` for a resync, but only listings without their own price override, because those don't show the base price.
- Money is integer cents end to end. The web app converts "12.29" to 1229 from the digits, never with `12.29 * 100` (which is 1228.9999999999998).

**Found by a test that failed only sometimes:** variants created in the same transaction share one `created_at`, so "order by created date" returned them in a random order. The list now breaks ties by SKU, and the tests look variants up by SKU instead of by position.

## 16. A lock stuck on a pooled connection

The integration tests run `prisma migrate deploy` on the test database first. Once it ran through Neon's pooler, the migration lock (a Postgres advisory lock) stayed on a pooled server connection that the pooler then kept reusing, so every later migration timed out. The test setup now refuses a pooled URL for migrations and uses `TEST_DIRECT_URL`, the same rule as `DIRECT_URL` for the main database.

## 17. The inventory engine: one conditional UPDATE per stock change

Every change to stock (reserve, release, ship, adjust, transfer) is one SQL statement whose `WHERE` carries the rule, for example `... SET reserved = reserved + 3 WHERE ... AND on_hand - reserved >= 3`. Postgres evaluates the condition and writes the row in one step while holding the row lock, so there is no gap between "check" and "write" for another request to slip into. Zero rows updated means "not enough stock", which becomes `409 INSUFFICIENT_STOCK` with the available and requested numbers.

- **Proved by tests:** 10 concurrent reservations for the last 3 units → exactly 3 succeed; 8 concurrent removals from 5 units → exactly 5 succeed and stock stops at 0.
- **Ledger:** every change writes an `inventory_movements` row in the same transaction. Opening count + receipts − shipments ± transfers always equals today's on-hand.
- **Transfers** lock both warehouse rows in a fixed order (by warehouse id) before changing them, so two opposite transfers at the same moment can't deadlock.
- **Low-stock alerts** fire only when available stock _crosses_ below the threshold (a pure function, unit-tested). Alerting while already low would notify on every sale.
- **Marketplaces:** any stock change marks the variant's listings `PENDING` for resync, except listings with a fixed `stockOverride`.
- These functions take a transaction client, so the orders module can reserve stock for every line of an order inside the order's own transaction: all lines or none.

Raw SQL is used where columns are compared with each other (`on_hand - reserved`), which Prisma's query builder can't express; every value is still passed as a parameter, never concatenated into the SQL text.

## 18. Orders: a state machine, one transaction per status change, optimistic locking

- **The workflow is one table** (`orders/workflow.ts`): which statuses can follow which, and which permission each move needs (managers confirm and cancel, the warehouse packs, ships and delivers). The API enforces it, and the order detail response includes `nextActions`, the moves the caller may make right now, so the UI's buttons come from the same rules.
- **A status change and its stock effect are one transaction.** Confirm reserves every line through the stock engine; if any line is short, the whole thing rolls back and the order stays `PENDING` (tested). Cancel releases the reservation; ship takes the units out of on-hand.
- **Optimistic locking:** the request carries the `version` the user was looking at, and the update is `WHERE id = ? AND version = ?`. If someone else changed the order first, the answer is `409 ORDER_CHANGED` and the UI reloads the order, instead of one person's change silently overwriting the other's. The same update also locks the order row, so two clicks on the same order are processed one after the other.
- **No deadlocks between orders:** lines are reserved in variant-id order, so two orders that share products always lock stock rows in the same order.
- **Prices come from the server.** A manual order sends only variant ids and quantities; unknown fields such as a price are rejected, not ignored.
- **Order numbers come from a Postgres sequence** (`nextval`), so two orders created at the same moment can't get the same number. Reading `MAX() + 1` in code would race.

**Test timeouts:** locally every query crosses to a cloud database (about 250 ms each), and one full workflow test makes ~60 queries, so the per-test limit is 60 s. In CI the database runs next to the tests.

## 19. Transaction time limits, found by a race test

The concurrent-removals test once returned two 500 errors instead of clean "not enough stock" answers. The stock data was still correct, but the cause was Prisma's default interactive-transaction limits (2 s to get a connection, 5 s for the whole transaction): when 8 requests queue for one stock row, each holding the row lock for a few round trips to the database, the last one in line ran out of time. The limits are now set explicitly (10 s / 20 s) and the test asserts the exact answers: five 200s and three 409s, never a 500. In production the API and database are in the same region, so a queue like this clears in milliseconds.

## 20. Marketplaces and background jobs

- **One adapter interface** (`pushListing`, `fetchNewOrders`) with a mock per marketplace. The mocks behave like real APIs where it matters: network delay, random temporary failures (throttling), and permanent rejections (Best Buy refuses prices under its minimum). A real Amazon SP-API integration is one new class; jobs, retries and UI stay the same.
- **Temporary vs permanent errors:** temporary errors are retried with exponential backoff (5 attempts for listing syncs), and the listing shows "attempt 2 of 5" meanwhile. Permanent errors fail at once with the marketplace's reason, because sending the same data again can't help. A final failure notifies admins and managers.
- **Jobs run on BullMQ (Redis) in production.** In local development without `REDIS_URL`, a small in-process queue with the same interface runs them; production refuses to start without Redis. Tests use the in-process queue and call `runJobs()`, so retries are tested deterministically with scripted adapters ("fail twice, then succeed").
- **The outbox pattern:** stock and price changes mark listings `PENDING` inside their own transaction. A sweeper job every 30 s queues those syncs. A change is never lost, even if Redis is down or a worker crashes mid-job (a listing stuck in `SYNCING` for 10 minutes goes back to `PENDING`).
- **A stock change during a sync isn't lost** (tested): the job marks the listing `SYNCING` before pushing and only marks it `SYNCED` if it's still `SYNCING` afterwards. A stock change in between sets it back to `PENDING`, so the final update matches nothing and the sweeper pushes the new quantity.
- **Order import is idempotent:** orders are keyed by `(marketplace, externalOrderId)` with a UNIQUE index. Importing the same order twice is a no-op, including two imports racing.
- **"Sync all" is one tracked run.** Each listing job counts its final result into the run with a single atomic `UPDATE`, so jobs finishing at the same moment can't miscount or both decide they were last.
- **Job ids de-duplicate** (`listing-<id>`), so the sweeper and a user's "Sync now" can't queue the same listing twice. Finished jobs are removed at once, because BullMQ also refuses a new job whose id still exists as a finished one.
- `msgpackr-extract`'s install script (a native speed-up, compiled with node-gyp) is denied: msgpackr works in plain JavaScript and Windows/CI builds stay simple.

## 21. Support: SLA, conversation, private attachments

- **SLA from priority** (urgent 4 h, high 8 h, medium 24 h, low 72 h), counted from when the ticket was opened. Changing the priority moves the deadline. Breach is computed live in every response (open and past the deadline, or resolved late) and also stored by an `sla-check` job every 5 minutes, which notifies the assignee and managers. The job flips the flag with a conditional update (`WHERE sla_breached = false`), so each breach is announced exactly once even if two workers run it.
- **Conversation:** the customer's messages, staff replies and internal notes (only staff see them). The first reply the customer can see sets `firstResponseAt` and moves an open ticket to "in progress"; notes don't.
- **Attachments are private.** Up to 3 per message, 5 MB each, and the type (images, PDF, plain text) is decided from the file's bytes. Every file is checked before anything is saved, so one bad file rejects the whole message. If saving the message fails, the stored files are deleted again. User file names are cleaned and only used for display: storage keys are random.
- **Downloads use a 5-minute link**, because a browser following a link can't send our in-memory access token. The API checks the permission first, then returns either an S3 pre-signed URL (production) or its own HMAC-signed URL (local storage). Changing the file id or the expiry breaks the signature. Files are always served as downloads (`Content-Disposition: attachment`) with `Content-Security-Policy: sandbox`, so an uploaded file can never run as a page on our domain.

**Found while testing in a browser:**

- If a user kept typing while a slow message (with files) was still sending, the earlier send's success handler cleared the box and wiped the new text. The reply box is now locked while sending, and the success message describes what was actually sent.
- Opening the download with `window.open` after waiting for the link is often blocked as a pop-up. The page now points the current tab at the link; because the file is an attachment, the browser downloads it and stays on the page.
- React's purity lint rule flagged `Date.now()` during render in the SLA countdown. A `useNow()` hook now ticks every minute, which also keeps the countdown current.

## 22. Live updates with Server-Sent Events

- **Why SSE, not WebSockets:** updates only flow server → browser. SSE is plain HTTP, so it goes through the same auth, proxy (the Next.js `/api` rewrite) and rate limits as everything else, and a dropped connection is just a new request.
- **Events carry no data**, only a type and an id (`{type: "order.updated", orderId}`). The browser marks the matching cached queries stale and TanStack Query refetches what's on screen through the normal API. So permissions still apply, the stream can't leak anything, and an event can never carry stale data.
- **Published after the commit**, never inside the transaction: a change that fails or rolls back announces nothing (tested).
- **Event bus behind one interface:** in memory for one process; Redis pub/sub when `REDIS_URL` is set, so with several API instances a change made on one reaches browsers connected to any of them.
- **The browser reads the stream with `fetch`**, not `EventSource`, because `EventSource` can't send the `Authorization` header and a token in the URL would end up in server and proxy logs. If the connection drops it reconnects with growing waits (1 s, 2 s, 4 s… up to 30 s), and after reconnecting refetches everything, since events may have been missed. A 25-second heartbeat keeps proxies from closing an idle stream. The header shows Live / Connecting / Offline.
- **Tested end to end:** in the browser, stock received by another user through the API appeared on an open page in about 3 seconds without a reload, through the Next.js proxy. An integration test opens a real stream over HTTP and checks the event arrives.
- The marketplaces page used to poll every 3 s while syncs ran; it now only polls as a fallback when live updates are down.

## 23. Notifications and the activity feed

- Notifications are per user; every query filters on the caller's id, so marking someone else's notification returns 404 (tested). The bell shows the unread count and the latest eight; live events keep it current without polling.
- The activity feed is the audit log as a timeline (admins and managers), with entries linking to the order, product, stock page or ticket they describe.
- Both use cursor paging ("load more"): they only grow, and new rows arriving while you read don't shift the pages the way `OFFSET` would.
- **Found by the full test run:** this router is mounted at `/api/v1` itself, so `router.use(requireAuth)` ran for every unknown `/api/v1/...` path and answered 401 instead of 404. Auth is now attached to each of its routes.

## 24. Dashboard: aggregated in SQL, cached for 60 seconds

- **One endpoint, `GET /dashboard/summary?days=7|30|90`**, returns everything the page shows. Every number is computed by Postgres (`SUM`, `COUNT`, `GROUP BY`, `FILTER`), and the eight queries run in parallel. Only totals travel, never the orders themselves.
- **"vs previous period"** compares the last N days with the N days before them in one query (`CASE WHEN placed_at >= from THEN 'current' ELSE 'previous'`). If the previous period had nothing, the change is `null` and the UI says so instead of showing "+∞%". Cancelled orders never count as revenue.
- **Days are whole UTC days, and missing days are filled with zero**, so a day without orders shows as a dip to $0, not a line drawn across the gap. Dates are sent to SQL as UTC strings: `placed_at` has no time zone, and a JS `Date` would be sent in the server's zone (IST), moving every day boundary by 5½ hours.
- **Cache-aside, 60 s, cleared by events.** The summary is cached in Redis (shared by every API instance) or in memory without Redis. Any order, stock, listing or ticket event clears it, and the browser refetches on the same event, so the dashboard is live while repeated views don't hit the database. If the cache fails, the request just computes fresh: a cache error never breaks the page.
- **Charts:** one series colour (checked for contrast and colour blindness in light and dark mode), thin marks, faint grid, and a hover tooltip on every chart. Channels are sorted largest first; statuses stay in workflow order. The period changes in KPI tiles are shown with an arrow and words, not green/red, because "up" isn't always good. Recharts is loaded with `next/dynamic`, so only the dashboard downloads it. The revenue chart also has a screen-reader table.
- **Workload tiles** (orders to fulfil, low stock, open/breached tickets, failed listings) link to the already-filtered list behind them.
- **Tested in a browser:** cancelling an order through the API updated an open dashboard in 0.6 s without a reload.

## 25. Global search (Ctrl+K)

- **`GET /search?q=`** (at least 2 characters) returns the top 5 products (name or any SKU), orders (number, marketplace order id, customer name or email) and customers (name or email). A group the caller can't read is `null`, so it's never searched and the UI hides it (a warehouse user gets no customers, tested).
- `contains` + `insensitive` becomes `ILIKE '%text%'`, which the `pg_trgm` GIN indexes from the first migration answer without scanning whole tables.
- **Found by a test:** Prisma does not escape LIKE wildcards, so searching `%` matched every row. One helper, `containsText()`, now escapes `%`, `_` and `\`, and every search box in the API uses it.
- The dialog opens with Ctrl+K / ⌘K, debounces typing, and supports the arrow keys and Enter. There's no customer page, so a customer result opens the orders list already searched by their email.

## 26. UX polish: one way to do each thing

- **One permission gate.** The app layout works out the permission a page needs from the same list the sidebar uses (plus the three "new" pages), so the menu and the page can't disagree. A role that opens a link it can't use sees "Not available for your role" instead of a raw 403 error. This replaced five separate per-page checks. It only decides what to show; the API still checks every request.
- **`useConfirm()` instead of `window.confirm`**, called the same way (`if (await confirm({...}))`), but styled, keyboard and screen-reader friendly, and able to explain the consequence. Used for deleting an image or variant, logging out everywhere, and deactivating a user. Cancelling an order already had its own dialog with a required reason.
- **Shared states:** `ErrorState` (message plus "Try again") and `EmptyState`. Pages used to show "Nothing here" when loading had actually failed; they now say it failed. Plus a 404 page and an error boundary that keeps the sidebar working if a page crashes.
- **A toast for every failed action:** a QueryClient-level handler shows the error for any mutation without its own `onError`, so nothing fails silently.
- **Keyboard and mobile:** a "Skip to content" link, visible focus rings, one `FilterBar`/`SearchInput` on every list (replacing six copies), and long product names wrap so money columns fit on a phone.
- **Checked by walking every page as every role** with a script (console errors, failed API calls, crashes, horizontal overflow, at 1280 and 390 px).
- **Found along the way:** background jobs started before the API had its port, so a second copy of the API (e.g. a leftover `npm run dev`) ran imports and syncs before failing with EADDRINUSE. Jobs now start only after the server is listening, and a port clash exits with a clear message.

## 27. End-to-end tests (Playwright) and CI

- **What's covered** (`apps/e2e`, 7 tests): logging in lands on the live dashboard; a wrong password shows the error; logged-out visitors are sent to login; a manager creates a product; a new order is confirmed, packed and shipped (with tracking); a warehouse user receives stock and the count goes up; a viewer sees no edit or status buttons and gets "Not available for your role" on admin pages.
- **Real everything:** a real browser, the real API and a production build of the web app, on a freshly migrated and seeded test database. API calls are used only for setup (e.g. making the order to work on) and for reading a number to compare; what a test checks always happens in the browser.
- **Can't touch real data or the dev servers:** the run takes only the `TEST_*` database URLs (never the main one), refuses any database that isn't `rove_test` or a local one, starts its own API and web app on ports 4100/3100, and builds into `.next-e2e`. Background jobs are off, so a random marketplace import can't change what a test asserts.
- **CI** has two jobs: `checks` (typecheck, lint, unit + integration tests on a Postgres service, build both apps) and `e2e` (Postgres and Redis services; the e2e API uses Redis, so live events and the dashboard cache are tested on Redis there). A failed run uploads screenshots and traces.
- **Found while setting this up:** the "Neon is down" moments during development were this network's DNS server returning no IPv4 address for Neon's pooler host (public DNS returns three). Locally the e2e run therefore uses the direct database URL. Setting the machine's DNS to 1.1.1.1 / 8.8.8.8 fixes it for the dev server too.
