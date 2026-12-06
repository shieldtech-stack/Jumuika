# Jumuika (MVP Foundation)

**The operating system for Kenyan groups.**

This workspace contains:
- `docs/Jumuika_Product_Blueprint.md` — product blueprint (source of truth)
- `docs/jumuika_kenyan_group_management_finance_pwa.html` — interactive UI prototype/reference
- `apps/api` — TypeScript API (Express + Prisma + SQLite dev DB)
- `apps/web` — React + TypeScript + Vite + Tailwind web app

## Current MVP slice (implemented)

This build follows the blueprint's core architectural decision: **one configurable group platform + one reusable financial engine + multiple activity modules**.

Implemented now:
- Auth (register/login, JWT) and group membership (multi-group capable)
- Group bootstrap (roles, funds, chart of accounts, enabled activities)
- Group creation from UI (multi-group) + group settings editing
- Activity module toggles (savings/loans/merry-go-round/welfare/development)
- Fund management (create funds; postings map to fund liability accounts)
- Members management (group-scoped)
- Contribution plans (configurable rules: amount/frequency/due day/fund/mandatory)
- Obligations per period (what members owe)
- **Manual contribution recording** (cash / M-Pesa manual confirmation / bank / Airtel manual)
- **Obligation-driven recording** (prefill from an unpaid obligation row)
- Double-entry ledger posting for every confirmed contribution (balanced `journal_entries` + `journal_lines`, immutable history)
- **Reversal flow** for mistakes (manager-only): marks contribution/payment reversed, posts a balancing reversing journal entry, restores obligation balance (no deletes)
- Dashboard summary (cash balance, fund balances, period collection/outstanding, recent contributions)
- Reports: period collections summary, member statement, audit log (API + UI Reports tab)
- Ledger and receipts view (with status, All/My receipts filter)

## Planned / future add-ons (not built yet)
- **M-Pesa STK Push & PayBill callback integration** (future add-on). Current flow records payments manually; the data model already includes `payment_transactions` with channel/reference/status for integration.
- Maker-checker approvals, reversals UI, period close
- Savings accounts/withdrawals, loans/table banking, merry-go-round, welfare workflows
- Reports/exports (PDF/Excel), as-at-date statements
- Meetings, documents, notifications (SMS/push/email)
- Platform super-admin, subscriptions/billing
- PostgreSQL + Redis/BullMQ production deployment hardening

## Local setup (Windows)

Prereqs: Node.js 20+ (tested with Node 24), npm.

1. Install dependencies:
   ```powershell
   npm install
   ```

2. Set up API env and database (SQLite for local dev):
   ```powershell
   Copy-Item apps/api/.env.example apps/api/.env -ErrorAction SilentlyContinue
   npm run db:setup
   npm run db:seed
   ```

3. Run API (terminal 1):
   ```powershell
   npm run dev:api
   ```
   API: http://localhost:4000

4. Run web (terminal 2):
   ```powershell
   npm run dev:web
   ```
   Web: http://localhost:5173

## Demo login (after seed)
- Phone: `0712345678`
- Password: `password123`
- Seeded group: **Upendo Community Group** (with sample plans, members, and one posted contribution)

## Key design notes
- All records are group-scoped (`group_id`) to enforce tenant isolation.
- Financial flow is separated: `contribution_plans` -> `contribution_obligations` -> `contributions`/`payment_transactions` -> `journal_entries`/`journal_lines`.
- Journal entries must balance (debit == credit) and are posted as immutable records; corrections should use reversals (reversal flow is a next step).
- Manual recording is the current source of truth for payments; STK/PayBill integration will plug into the same payment + ledger pipeline with idempotent callbacks/reconciliation.
- SQLite is used for local development convenience; the schema is designed to move to PostgreSQL for production (per blueprint).
