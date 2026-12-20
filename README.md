# Life Management System (MVP)

Multi-tenant personal finance + business app. Ledger-first (double-entry), English/Kiswahili, TZS default.
Built from *Life Management System – Full Project Documentation v1.0* (MVP scope, section 16.1).

## Stack
React + Vite (TS) · Node/Express (TS) · PostgreSQL + Prisma · Zod · JWT. One Render web service serves API + built UI.

## Implemented
Auth, personal/business workspaces, roles (owner/admin/finance_manager/editor/viewer, enforced server-side),
accounts, categories (seeded from Appendix A), income sources, income/expense/transfer posting via balanced journal entries,
reversals (no hard delete), idempotency keys, plans, budgets, allocations (reservation, not expense, over-allocation blocked),
dashboard (Total / Allocated / Available), cash-flow + category + income-by-source reports, audit log, EN/SW UI.

## Not yet (later phases per roadmap)
OTP verification, member invitations, savings/investments/debts/goals, subscriptions/billing, payment providers (USSD push),
AI assistant, PDF/CSV export, cross-currency transfers, background jobs/notifications, tests.

## Run locally
```
cd api && cp .env.example .env && npm i && npx prisma db push && npm run dev
cd web && npm i && npm run dev
```

## Deploy (Render)
Push to GitHub → Render → New → Blueprint → select repo (uses `render.yaml`: web service + Postgres).
Schema is applied with `prisma db push` at start; switch to `prisma migrate` once the schema stabilises.
