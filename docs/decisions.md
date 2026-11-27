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
