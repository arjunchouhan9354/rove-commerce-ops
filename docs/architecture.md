# Architecture

How the pieces fit together, how a request travels, and how background work and live updates flow. The reasons behind each choice are in [decisions.md](decisions.md); the tables are in [er-diagram.md](er-diagram.md).

## The big picture

```mermaid
flowchart LR
    browser["Browser<br/>Next.js app (React, TanStack Query)"]

    subgraph vercel["Vercel"]
        web["Next.js<br/>pages + /api/* rewrite"]
    end

    subgraph render["Render"]
        api["Express API<br/>routes → controller → service"]
        worker["Job worker<br/>(same process, RUN_WORKER)"]
    end

    subgraph data["Managed services"]
        pg[("Neon Postgres<br/>via Prisma")]
        redis[("Redis<br/>BullMQ queue · pub/sub · cache")]
        s3[("Neon Object Storage (S3)<br/>public images · private attachments")]
    end

    mp["Marketplaces<br/>(mock adapters)"]

    browser -- "HTTPS, same origin" --> web
    web -- "/api/* forwarded" --> api
    browser -. "images (public bucket)" .-> s3
    api --> pg
    api -- "enqueue jobs · publish events · cache" --> redis
    api -- "upload · signed links" --> s3
    redis -- "jobs" --> worker
    worker --> pg
    worker --> mp
    worker -- "events" --> redis
```

- **One origin for the browser.** The browser only talks to the Next.js site; `/api/*` is forwarded to Express. So the refresh-token cookie is first-party and there's no CORS preflight.
- **The API is stateless.** Sessions live in Postgres, jobs, events and the dashboard cache in Redis, files in object storage. A second API instance needs no code change.
- **Without Redis** (local development) the queue, the event bus and the cache fall back to in-process versions behind the same interfaces. Production requires `REDIS_URL` (the env check refuses to start without it).

## Code layout

```
apps/
  api/                    Express 5 + TypeScript
    src/
      app.ts              builds the app (middleware order, module mounting); no listen()
      server.ts           picks storage / queue / events / cache, starts the worker, listens
      config/env.ts       every setting validated with Zod at startup
      middleware/         auth, validate (handle), rate limit, upload, errors, request log
      lib/                prisma, storage, events, cache, audit, notifications, jwt, ...
      jobs/               queue interface, BullMQ and in-process queues, job handlers
      modules/<name>/     routes → controller → service (+ schemas, + jobs)
      docs/openapi.ts     Swagger, generated from the same Zod schemas
    prisma/               schema, migrations, seed
    tests/                unit (pure rules) and integration (HTTP + real Postgres)
  web/                    Next.js 16 App Router
    src/app/(app)/        one folder per page; layout = sidebar, header, permission gate
    src/components/       shared UI (shadcn/ui), dashboard charts, dialogs
    src/lib/              api client, auth, live events, types, formatting
  e2e/                    Playwright tests against the real API and a production build
```

Each API module has the same four layers, so they read the same way:

| Layer          | Does                                                                 | Doesn't            |
| -------------- | -------------------------------------------------------------------- | ------------------ |
| `*.routes.ts`  | URL + method → permission check → controller                         | contain logic      |
| `*.controller` | validates input with Zod (`handle()`), calls the service, sends JSON | touch the database |
| `*.service.ts` | the business rules, transactions, audit log, events                  | know about HTTP    |
| Prisma         | SQL, constraints, indexes                                            |                    |

## A request, end to end

Confirming an order, the most involved write:

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant N as Next.js
    participant A as Express API
    participant DB as Postgres
    participant R as Redis

    B->>N: POST /api/v1/orders/:id/status {status: CONFIRMED, version: 3}<br/>Authorization: Bearer (access token)
    N->>A: forwarded
    A->>A: helmet · CORS · request id · rate limit<br/>requireAuth (JWT) → permission for this step (orders:manage)<br/>Zod validates the body
    A->>DB: BEGIN
    A->>DB: UPDATE orders SET status, version+1 WHERE id AND version = 3
    Note over A,DB: 0 rows → someone changed it → 409 Conflict
    loop each line, in variant order (no deadlocks)
        A->>DB: UPDATE inventory_levels SET reserved += qty<br/>WHERE on_hand - reserved >= qty
        Note over A,DB: 0 rows → not enough stock → ROLLBACK, 409, nothing reserved
        A->>DB: INSERT inventory_movements (ledger)
    end
    A->>DB: INSERT order_status_history, audit_logs
    A->>DB: COMMIT
    A->>R: publish {order.updated} {inventory.updated} {dashboard.refresh}
    A-->>B: 200 order with next allowed actions
    R-->>B: (other tabs, via SSE) refetch what's on screen
```

- **Errors** always come back as `{ error: { code, message, details? } }`. Unexpected ones are logged with the request id and returned as a plain 500 (no stack traces).
- **Events are published after the commit**, never inside the transaction, so a rolled-back change announces nothing.

## Logging in and staying logged in

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant DB as Postgres

    B->>A: POST /auth/login (email, password)
    A->>DB: check bcrypt hash · create session (hash of a random refresh token)
    A-->>B: access token (15 min, kept in memory only)<br/>+ Set-Cookie rove_rt (httpOnly, path /api/v1/auth)
    Note over B: page reload: memory is empty
    B->>A: POST /auth/refresh (cookie only)
    A->>DB: find session by token hash → rotate: new token, old one kept as "previous" for 10 s
    A-->>B: new access token + new cookie
    Note over A: an older token used again = stolen → the whole session is revoked
```

## Background jobs

```mermaid
flowchart LR
    subgraph triggers["What creates work"]
        t1["Stock change<br/>(marks listings PENDING)"]
        t2["Timers: sweep 30 s,<br/>order import 5 min, SLA check 5 min"]
        t3["Manager clicks Sync / Import"]
    end
    q[["Queue<br/>BullMQ on Redis<br/>(in-process without Redis)"]]
    subgraph handlers["Job handlers"]
        h1["listing-sync<br/>5 attempts, backoff"]
        h2["order-import<br/>idempotent per external id"]
        h3["sweep-pending-listings"]
        h4["sla-check<br/>flags + notifies once"]
    end
    t1 --> h3
    t2 --> q
    t3 --> q
    h3 -- "one job per marketplace" --> q
    q --> h1 & h2 & h4
    h1 -- "Temporary error → retry later<br/>Permanent error → FAILED, notify" --> mp["Marketplace adapter"]
    h2 --> mp
```

- **Listing sync** sends each listing's effective price and quantity (buffer and overrides applied). A listing moves PENDING → SYNCING → SYNCED or FAILED; the SYNCING step is a conditional update, so two workers can't sync the same listing at once.
- **Order import** creates orders and reserves stock exactly like a manual order. `(marketplace_id, external_order_id)` is unique, so a retried or repeated import never duplicates an order.
- **Every run** is recorded in `sync_runs` (counts updated with one atomic UPDATE), shown on the Marketplaces page.

## Live updates

```mermaid
sequenceDiagram
    participant W as Writer (any user, any API instance, or a job)
    participant R as Redis pub/sub
    participant A as API instance holding the stream
    participant B as Browser (TanStack Query)

    B->>A: GET /api/v1/events (fetch + reader, Bearer token)
    A-->>B: text/event-stream (heartbeat every 25 s)
    W->>R: publish {type: "order.updated", orderId}
    R->>A: message
    A-->>B: event: order.updated
    B->>B: mark ["orders"], ["order", id], ["inventory"], ["dashboard"] stale
    B->>A: refetch what's on screen (normal API, permissions apply)
```

Events carry only a type and an id, never data, so the stream can't leak anything a user isn't allowed to see. If the connection drops, the browser reconnects with growing waits (1 s → 30 s) and refetches everything once it's back.

## Files

- **Product images** go to the public bucket under random names and are served straight from storage (cacheable forever: a new upload gets a new name).
- **Ticket attachments** go to the private bucket. To download, the API checks the permission and returns a 5-minute link: an S3 pre-signed URL, or an HMAC-signed API URL with local storage.
- **File types are decided from the bytes** (magic numbers), not the file name or the browser's claim.

## Testing

| Level       | Where                        | What it proves                                                                                                                                                                     |
| ----------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | `apps/api/tests/unit`        | pure rules: permissions, order workflow, pricing, SLA, stock rules, tokens                                                                                                         |
| Integration | `apps/api/tests/integration` | every module over HTTP against a real Postgres: auth rotation, race conditions (two confirms, two imports), permissions, files, jobs with scripted marketplace failures, SSE, docs |
| End-to-end  | `apps/e2e`                   | a real browser on a production build: login, create product, order flow, stock, viewer permissions                                                                                 |
| CI          | `.github/workflows/ci.yml`   | all of the above on every push, with Postgres and Redis containers, plus builds of both apps                                                                                       |
