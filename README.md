# Rove Commerce Ops

A Commerce Operations Platform: one admin app to manage products, inventory, orders, marketplace listings (Amazon, Walmart, Shopify, eBay, Best Buy) and customer support.

> Work in progress. The full README (architecture, decisions and trade-offs, setup, test credentials) is written as the modules are finished.

## Stack

- **Web:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **API:** Node.js, Express 5, TypeScript, layered modules (routes → controller → service → Prisma)
- **Database:** PostgreSQL with Prisma (migrations, transactions, indexes)

## Run locally

Requires Node.js 24 or newer (see `.nvmrc`).

```bash
npm install
cp apps/api/.env.example apps/api/.env      # then fill in DATABASE_URL
cp apps/web/.env.example apps/web/.env.local
npm run db:generate -w apps/api
npm run dev:api                              # http://localhost:4000/api/health
npm run dev:web                              # http://localhost:3000
```

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
