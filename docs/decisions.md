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
