# Jumuika — Build Status Report (vs Product Blueprint)

**Date:** 2026-12-08  
**Workspace:** `C:\Users\Administrator\Desktop\Jumuika`  
**Sources reviewed:** `docs/Jumuika_Product_Blueprint.md` (blueprint), `docs/jumuika_kenyan_group_management_finance_pwa.html` (prototype), `apps/api` (API), `apps/web` (web app), `README.md`

## 1. Executive Summary

An MVP foundation has been built, aligned to the blueprint’s core architectural decision: **one configurable group platform + one reusable financial engine + multiple activity modules**.

What is working now is a **single vertical slice** for group setup and contribution management with manual payment recording and real double-entry ledger posting:
- Multi-group capable auth and group-scoped access.
- Group bootstrap (roles, funds, chart of accounts, enabled activities).
- Contribution plans, period obligations, manual contribution recording, immutable journal postings, and manager-only reversals.
- Dashboard, collections/member statement reports, audit log, and a basic web UI.

What is **not** built yet (intentionally or pending): M-Pesa STK/PayBill integration (deferred by instruction; manual recording is active), full PWA/offline sync, full RBAC/approvals/maker-checker, savings/loans/MGR/welfare workflow modules, meetings/notifications/documents, PDF/Excel report suite, super-admin/subscriptions, and production infrastructure/compliance hardening.

## 2. What Was Built (Evidence)

### 2.1 Workspace / stack
- Monorepo-style workspace: `apps/api`, `apps/web`, `docs/`.
- API: TypeScript, Express, Prisma, JWT auth, Zod validation. Local dev DB: SQLite (`apps/api/prisma/dev.db`); blueprint targets PostgreSQL for production.
- Web: React + TypeScript + Vite + Tailwind (`apps/web`).
- Prototype/blueprint preserved in `docs/` for reference.

### 2.2 Data model (Prisma)
Implemented models (`apps/api/prisma/schema.prisma`):
`User`, `Group`, `Role`, `GroupMember`, `GroupActivity`, `FinancialFund`, `FinancialAccount`, `ContributionPlan`, `ContributionObligation`, `PaymentTransaction`, `Contribution`, `JournalEntry`, `JournalLine`, `AuditLog`.

This covers the MVP contribution/ledger path and group tenancy. It does **not** yet cover the full blueprint entity set (loans/savings accounts/MGR/welfare/meetings/documents/notifications/approvals/subscriptions/etc.).

### 2.3 API endpoints (implemented)
Auth (`/api/auth`): register, login, me.  
Groups (`/api/groups`): create group; get group; update group; list/add members; list/create funds; list accounts; list roles; toggle activity.  
Contributions: list/create contribution plans; list obligations (auto-ensures current-period obligations for active plans/members); record manual contribution; list/get contributions; reverse contribution.  
Ledger: list journal entries; trial balance.  
Dashboard: group dashboard summary.  
Reports: collections summary, member statement, audit logs.  
Health: `/api/health`.

### 2.4 Web UI (implemented)
- Login/register screen.
- Authenticated app shell with group switcher and tabs: **Dashboard, Contributions, Ledger, Members, Reports, Settings**.
- Dashboard: cash/fund balances, period collected/outstanding, my obligations, recent contributions; manager can create another group.
- Contributions: plan list/create, obligations table (with “Record” prefill), manual contribution form (cash/M-Pesa manual/bank/Airtel manual), recorded contributions list with reversal action, “All/My receipts” filter.
- Ledger: journal entries with debit/credit lines and status.
- Members: member list and add-member form (manager).
- Reports: period collections summary, my member statement, audit log.
- Settings: group profile edit, activity module toggles, fund creation/list.

## 3. Blueprint Coverage Matrix

Legend: **Built** = implemented in MVP; **Partial** = some foundation exists; **Not built** = not implemented.

| Blueprint area | Status | What exists | Gap / notes |
|---|---|---|---|
| 1. Product overview (multi-tenant configurable PWA) | Partial | Multi-group data model/UI, configurable plans/activities/funds, web app shell; basic PWA shell (manifest + service worker + install metadata). | Not a full offline-first PWA (no background sync/offline mutation queue). Not all group types/workflows supported. |
| 2. Core principles | Partial | One platform/multi-group; configurable plans; members can belong to multiple groups (model + UI); manual payments recorded; server-side posting. | Full audit/approvals/reconciliation/payments integration incomplete. |
| 3.1 Group registration/configuration | Partial | Create group, bootstrap defaults, edit settings, toggle activities, create funds. | No full onboarding wizard, no invite workflow, no subscription/plan gating, limited settings. |
| 3.2 Member management | Partial | Add/list members, member numbers, role assignment, active/suspended/exited status, suspension reason/timestamp/audit, manager guards, profile fields (national ID, next of kin, beneficiary), member history view, maker-checker approval for status/role changes, invite/create+accept flow (MVP), exit-settlement recording (MVP). | No SMS/WhatsApp invite delivery, applications/approval workflow, death workflows, dependants/category changes, full exit clearance/payout workflow. |
| 3.3 Roles & permissions | Partial | Roles per group; manager check for sensitive actions; group access middleware. | Permissions not fully enforced by permission keys; no configurable permission UI; no maker-checker; no 2FA. |
| 3.4 Configurable contributions | Partial | `ContributionPlan` supports amount type/frequency/due day/grace/penalty/mandatory/fund/date fields; API create/list; UI creates basic plans. | UI does not expose full rule set (grace/penalty/variable/one-time/event/start-end/eligible categories/approval rules). No penalty engine/scheduling. |
| 3.5 Savings management | Not built | Savings fund/account concepts exist in bootstrap/ledger. | No savings accounts/products, deposits/withdrawals workflow, locked savings/shares/interest. |
| 3.6 Table banking/loans | Not built | Loans activity toggle + loan accounts placeholders in chart. | No loan products/applications/guarantors/approvals/disbursement/schedules/repayments/arrears. |
| 3.7 Merry-go-round | Not built | Activity toggle only. | No cycles/rosters/payouts/missed-payment rules. |
| 3.8 Welfare/funeral | Not built | Welfare fund/account and activity toggle. | No welfare schemes/events/benefits/eligibility/payout workflows. |
| 3.9 Financial accounting/ledger | **Built (MVP slice)** | Chart of accounts per group; double-entry `JournalEntry`/`JournalLine`; balanced posting validation; immutable posting; reversal entries; trial balance endpoint + CSV export + UI table; fund balances derived from ledger; basic books-close-through guard on postings/reversals; maker-checker approval flow for contribution reversals. | No full period-close workflow/approvals, no bank reconciliation, no automated adjustments. |
| 3.10 Payments & reconciliation | Partial | `PaymentTransaction` model; manual channels (cash/M-Pesa manual/bank/Airtel manual); unique group reference; contribution records linked to payment+journal. | **M-Pesa STK/PayBill/Airtel API integration not built (future add-on per instruction)**. No callbacks, idempotent provider processing, matching queue, reconciliation UI, or provider monitoring. |
| 3.11 Meetings & communication | Not built | — | No meetings/attendance/announcements/SMS/push/email. |
| 3.12 Documents & reports | Partial | Reports: collections summary, arrears, member statement (self/manager-selected), audit logs, trial balance; CSV exports for collections/arrears/member statement/trial balance. | No documents module, no PDF/Excel exports, no full report set (cashflow/balance sheet/MGR/welfare/etc.), limited as-at-date support. |
| 3.13 Platform subscriptions | Not built | — | No plans/billing/entitlements. |
| 3.14 Platform super-admin | Not built | — | No tenant admin console/monitoring/support/analytics. |
| 4. Contribution engine separation | **Built (core path)** | `ContributionPlan` -> `ContributionObligation` -> `Contribution/PaymentTransaction` -> `JournalEntry/JournalLine` implemented. | Not all rule dimensions enforced; no automated schedule engine/penalties. |
| 5. Activity templates | Partial | Activity toggles and fund scaffolding exist. | No actual savings/loan/MGR/welfare transaction workflows. |
| 6. Financial architecture controls | Partial | Balanced postings; references; immutable journal rows; reversal (no delete) for contributions; audit log; tenant-scoped records. | No maker-checker, no period close, no bank/M-Pesa reconciliation, no formal reversal entity workflow beyond contribution reversal, limited audit coverage. |
| 7. Member/group admin lifecycle | Partial | Create group/member, roles, member number. | Missing most lifecycle and profile fields required by blueprint. |
| 8. Roles/permissions | Partial | Basic roles seeded; manager gating. | No fine-grained permission enforcement/UI; no auditor/platform-admin separation in practice. |
| 9. Application interfaces | Partial | Member/admin-like combined shell based on role; group switcher; dashboard/contributions/ledger/members/reports/settings screens. | Not the full member/admin/super-admin IA from blueprint; many screens missing. |
| 10. Kenyan payment integration | Not built (deferred) | Manual recording channels; data model ready for integration fields. | No Daraja/STK/PayBill callbacks, no provider reconciliation, no Airtel/bank integrations. |
| 11. Technical architecture | Partial | React+TS+Vite web; Node/TS API; Prisma; modular routers. | No NestJS, no PostgreSQL in runtime, no Redis/BullMQ, no S3 storage, no push/SMS/email, no monitoring stack, no production deployment setup. |
| 11. PWA requirements | Partial | Theme color, web manifest, icon, service worker (app-shell cache; API calls not cached), install metadata. | No background sync/offline mutation queue, no push notifications, limited offline data support. |
| 12. Database entities | Partial | 15 core entities implemented. | Many blueprint entities missing (savings accounts, loan models, MGR, welfare, meetings, attendance, notifications, documents, approvals, subscriptions, etc.). |
| 13. Reports & financial intelligence | Partial | Collections summary, arrears, member statement, audit log, trial balance (API/UI/CSV). | Missing most required reports and PDF/Excel export; as-at-date reporting limited. |
| 14. Security/trust/compliance | Partial | JWT auth, password hashing, group-access checks, basic role gating, audit logs, Zod validation. | No 2FA, no encryption-at-rest controls, no rate limiting/lockout, no maker-checker, no backup/DR, no suspicious-tx monitoring, no ODPC/regulatory workflows, no data export/closure flows. |
| 15. Business model | Not built | — | No subscription/billing implementation. |
| 16. Roadmap / 17. Pilot readiness | Partial | Phase 1/2 foundation started. | Not pilot-ready for real money operations or full multi-activity groups. |

## 4. Alignment With Blueprint (Key Decisions)

**Aligned**
- Core decision followed: configurable group platform + reusable financial engine + activity modules.
- Group scoping (`groupId`) applied across core records; API uses group-access middleware.
- Financial separation followed for the built slice: plan -> obligation -> contribution/payment -> journal lines.
- Double-entry posting is validated (balanced) and posted server-side.
- Corrections use reversal entries (no delete path for recorded contribution journal).
- Manual contribution recording is the active payment path (per instruction); M-Pesa STK push is deferred.

**Partially aligned / deviations**
- SQLite used for local dev; blueprint recommends PostgreSQL.
- Express used (lightweight) instead of recommended NestJS modular backend.
- Permission model is role-name based in code, not fully configurable permission-engine enforcement.
- Obligation generation is available on-demand and via manager-triggered/schedulable API endpoints (idempotent generate/scan). No background job runner/cron worker is wired in-process yet.
- Reminders/penalties are MVP-level: overdue status + reminder scan timestamps + optional penalty amount applied to obligation amountDue; no SMS/WhatsApp delivery and no automatic penalty ledger posting.
- PWA is baseline only (manifest/service worker/app-shell cache), not full offline mutation sync/push.

## 5. Known Gaps / Risks

1. **Payments:** No real M-Pesa/Airtel/bank integrations, no callback idempotency/reconciliation queue; manual records depend on operator accuracy.
2. **Controls:** No maker-checker approvals, no period close, no user-facing reversal/audit drill-down beyond basic list.
3. **Security:** No 2FA, rate limiting, session revocation/refresh strategy hardening, or comprehensive audit coverage.
4. **Tenancy:** App-level checks exist, but no DB-level RLS/policies (and SQLite dev DB is not production target).
5. **Data integrity operations:** No backup/restore/DR runbooks; local SQLite file can corrupt (already observed during setup) and must be recreated in dev.
6. **Functional coverage:** Savings/loans/MGR/welfare are not real workflows yet; reports/exports are minimal.
7. **Quality:** No automated tests (unit/integration/e2e), no CI, no migration-to-Postgres verification.

## 6. Recommended Next Build Steps (Priority)

1. **Harden the financial core:** maker-checker approvals, period close, explicit reversal audit UI, idempotency keys for all money actions, PostgreSQL migration.
2. **Complete contribution engine:** expose full rule fields in UI, scheduled obligation generation (BullMQ), penalties/grace handling, arrears views.
3. **Payments add-on (when ready):** M-Pesa STK/PayBill via authorized provider, callback verification + idempotent processing, reconciliation queue/UI (keep manual path).
4. **Member lifecycle & RBAC:** invitations, member profile/status flows, configurable permission enforcement, 2FA for privileged roles.
5. **Module workflows on same ledger:** savings accounts, loans, MGR, welfare events/payouts.
6. **Reports/PWA/ops:** required statements/exports (PDF/Excel), real PWA (manifest/SW/offline-safe), tests/CI, monitoring, backups.

## 7. Bottom Line

The project has a **working MVP foundation** for the blueprint’s most important core: group-scoped configuration plus a real double-entry contribution ledger with manual recording. It is suitable for **demo/internal validation** of that slice, but **not yet ready** for pilot/production use for real group money without the controls, integrations, workflows, and compliance hardening listed above.

## 8. Progress Update (2026-12-07)

Implemented after the initial report (typechecked: API + web):

- **Contribution plan configuration (engine UI gap):** plan create form now exposes purpose, amountType (FIXED/VARIABLE), graceDays, and penaltyAmount; plans show these fields and can be activated/deactivated.
- **API:** `PATCH /api/groups/:groupId/contribution-plans/:planId` (manager-only, audited) for plan updates/activation.
- **Member lifecycle (partial):** manager can suspend/activate/exit a member from the UI; API `PATCH /api/groups/:groupId/members/:memberId` (status/roleId/memberNo, audited). Self-status change blocked in UI/API.
- **Reports/exports:** CSV export endpoints for collections summary and member statement (`/reports/collections/export`, `/reports/member-statement/export`) with UI "Export CSV" buttons. Member-statement export respects self-vs-manager access.

## 9. Progress Update (2026-12-08)

Implemented (typechecked: API + web):

- **Member suspension guard (accidental-action protection):** UI now requires a reason (min 3 chars), a confirm dialog, and a typed confirmation (`SUSPEND`/`EXIT`) before suspending/exiting a member. Reactivation also requires a reason.
- **Suspension reason exposed:** `GroupMember` now stores `statusReason`, `statusChangedAt`, `statusChangedById` (schema synced to dev DB). API requires reason on any member status change and stores/returns it; UI displays the reason in the Members table.
- **Server-side safeguards:** cannot suspend/exit own membership; cannot suspend/exit the last active manager; manager-only access enforced; status changes audited as `MEMBER_SUSPENDED` / `MEMBER_EXITED` / `MEMBER_REACTIVATED` with previous status + reason metadata.
- **Manager safety:** API blocks demoting/removing role from the last active manager (in addition to suspension/exit guards).
- **Operational enforcement:** group access middleware blocks non-ACTIVE members; obligation generation targets ACTIVE members only; manual contribution recording now rejects non-ACTIVE members and inactive plans (API + UI guard); manual-recording UI only lists active members.
- **Member statement (manager view):** managers can select any member and view/export that member's statement (self-view remains default for non-managers). Export filename includes member identity.
- **Member admin UX:** active-only member/plan selection in manual recording, role can be changed inline in Members table, and suspension metadata (reason/date) is visible.
- **Ledger visibility:** trial balance endpoint now has CSV export (`/api/groups/:groupId/trial-balance/export`) and the Ledger tab shows a trial-balance summary/table with export.
- **Reports depth:** added arrears report/API + CSV export (`/api/groups/:groupId/reports/arrears`, `/export`) and surfaced arrears table in Reports tab.
- **PWA baseline:** added web manifest, app icon, service worker (app-shell/static asset cache; API bypass) and production SW registration. This is installable/basic offline-shell only (no offline mutation sync/push).
- **Period close (MVP workflow):** `Group.booksClosedThrough` remains the posting guard. Close/reopen now goes through maker-checker approvals (request/approve in UI), with audit actions (`BOOKS_CLOSED`/`BOOKS_REOPENED`). Manual/journal reversal requests and manual postings are blocked on/before the closed-through date.
- **Member profile/lifecycle (partial):** `GroupMember` now stores `nationalId`, next-of-kin, beneficiary (name/phone/relation), notes, and exit-settlement fields (schema synced). Add-member/invite UI captures profile fields; managers can edit profile fields; Members tab shows profile summary/history. Exit settlement can be recorded for EXITED members (`POST /api/groups/:groupId/members/:memberId/exit-settlement`, audited).
- **Still deferred/not built:** M-Pesa STK/PayBill integration (manual recording remains active), loans/savings/MGR/welfare workflows, PDF/Excel full report suite, 2FA/production hardening, full member onboarding/exit workflow (applications/approvals/dependants/death/clearance payout posting), SMS/WhatsApp provider integration for reminders (webhook/log hook exists).


## 10. Progress Update (2026-12-09)

Implemented (typechecked: API + web; Prisma schema synced):

- **Scheduled/schedulable contribution cycle generation (MVP):** added manager endpoint `POST /api/groups/:groupId/contribution-cycles/generate` (optional `periodLabel`) to idempotently create DUE obligations for active members across active plans for a period. Uses plan `dueDay`/`graceDays` and stores `dueDate` on obligations.
- **Overdue/grace handling:** obligations GET now ensures period obligations exist and marks overdue obligations as `OVERDUE` when past due date + grace period (status update only). Dashboard summary now includes `overdueCount`.
- **Reminder/penalty scan (MVP automation hook):** added manager endpoint `POST /api/groups/:groupId/contribution-reminders/scan` (optional `periodLabel`, `applyPenalties`, `sendReminders`, `forceResend`, `cooldownHours`). Scan marks overdue, stamps `lastReminderAt`, returns reminder payloads (name/phone/plan/outstanding/message preview), and can optionally apply configured plan penalty once (`penaltyAppliedAt`, `penaltyAmountApplied`, increases `amountDue`). Audited as `CONTRIBUTION_CYCLE_GENERATED` / `CONTRIBUTION_REMINDER_SCAN_RUN`.
- **Reminder delivery/logging (MVP):** added `ReminderDeliveryLog` (Prisma) + delivery helper. Scan can log reminders to console/DB and optionally POST to a configured webhook (`REMINDER_WEBHOOK_URL`, optional `REMINDER_WEBHOOK_SECRET`). Cooldown prevents repeat reminder spam (`REMINDER_COOLDOWN_HOURS`, default 24). Manager endpoint `GET /api/groups/:groupId/reminder-logs` and Contributions-tab log table added.
- **Scheduler/worker hooks:** added optional in-process scheduler (disabled by default) via env (`SCHEDULER_ENABLED`, interval/penalty/reminder flags) started from API boot. Added runnable job command for external cron/Task Scheduler: `npm run jobs:contribution-cycle` (root) / `npm run jobs:contribution-cycle -w apps/api -- --period YYYY-MM [--groupId ...] [--apply-penalties] [--no-send-reminders] [--force-resend] [--cooldown-hours N]`.
- **UI:** Contributions tab now has manager controls for cycle period (month), "Generate obligations", "Scan reminders / mark overdue", and "Apply penalties + scan" (confirm guard), plus a reminder delivery log table. Dashboard shows overdue obligation count.
- **Important limits:** no BullMQ/Redis worker yet (single-process interval scheduler + external cron command only); no SMS/WhatsApp provider integration (webhook/log delivery hook only); penalties are applied to obligation balances (no automatic ledger/journal posting); no notification inbox/preferences.


## 11. Status (Current)

- **#3 Scheduled obligation generation + grace/penalty/reminder automation:** DONE (MVP) ? includes schedulable API endpoints, reminder scan with cooldown/logging/webhook hook, optional in-process scheduler, and external cron/Task Scheduler command. See Section 10.
- **#4 PWA offline mutation queue/sync + push:** DONE (MVP baseline). Implemented local offline mutation queue (localStorage) for non-GET API calls, auto replay on reconnect/boot/manual "Sync now", sync status banner/UI, idempotency-key replay support on API (`IdempotencyKey` + middleware), and push wiring baseline (service worker push/notificationclick handlers, client subscription API, server subscription/VAPID-public-key endpoints).
- **Recommended next implementation:** #4 (PWA offline mutation queue/sync + push), then production-hardening (Postgres migration, auth/rate limiting, tests/CI, backup/restore).


## 12. Progress Update (2026-12-09, #4 PWA Offline/Push MVP)

Implemented (typechecked: API + web; Prisma schema synced):

- **Offline mutation queue (web):** `apps/web/src/offlineQueue.ts` stores queued non-GET API mutations in localStorage. `apps/web/src/api.ts` queues mutations when offline or network fetch fails and returns a queued response (`{ queued: true }`) so UI can continue gracefully.
- **Sync/replay:** `apps/web/src/sync.ts` replays queued mutations on boot, when connection returns, and via manual "Sync now". Uses `x-idempotency-key` per queued item; drops obvious validation/conflict/permission errors; keeps retryable network/server failures queued.
- **Sync UI:** `AppShell` shows offline/sync/pending/error banner, pending count, and manual "Sync now". Key mutations show "saved offline..." notices when queued.
- **Idempotency (API):** added `IdempotencyKey` Prisma model + `apps/api/src/middleware/idempotency.ts` (wired in `apps/api/src/index.ts`) to replay stored JSON responses for repeated `x-idempotency-key` requests (same method/path/user/body hash).
- **Push baseline wiring:** service worker (`apps/web/public/sw.js`) now handles `push` and `notificationclick`; web client (`apps/web/src/push.ts`) requests permission, subscribes via PushManager (when VAPID key configured), and registers subscription with API. API endpoints: `GET /api/push/vapid-public-key`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe` (`apps/api/src/modules/push/router.ts`), with `PushSubscription` Prisma model.
- **Limits:** no Background Sync API/service-worker mutation queue; localStorage queue is same-device/browser only and not encrypted; conflict resolution is basic (drop obvious 4xx validation/conflicts, retry others); no server-side web-push send job/VAPID key generation yet (subscription/storage + SW receive wiring is ready).
