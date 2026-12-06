# JUMUIKA – Product Blueprint

**The operating system for Kenyan groups.**

*One platform. Every group. Every contribution. Every goal.*

## 1. Product overview

Jumuika is a multi-tenant, configurable group-management and financial management Progressive Web Application (PWA) designed for Kenyan groups and associations.

It will support chamas, savings groups, table banking, merry-go-rounds, funeral welfare, investment clubs, community organizations, church groups, staff welfare associations and other membership-based organizations.

Each group will configure its own activities, contribution rules, financial accounts, approval workflows and membership structure.

## 2. Core product principles

- One platform serving multiple independent groups.
- Multiple activities can operate within one group.
- Financial rules are configurable without code changes.
- Members can belong to multiple groups.
- Financial transactions are transparent and auditable.
- Payments are integrated through authorized providers.
- The PWA works across mobile, tablet and desktop.

## 3. Functional modules

1. Group registration and configuration.
2. Member management.
3. Roles and permissions.
4. Configurable contributions.
5. Savings management.
6. Table banking and loan management.
7. Merry-go-round management.
8. Funeral and welfare management.
9. Financial accounting and ledger.
10. Payments and reconciliation.
11. Meetings and communication.
12. Documents and reports.
13. Platform subscription management.
14. Platform super-administration.

## 4. Configurable contribution engine

Every contribution plan should support:

- Name and purpose.
- Fixed or variable amount.
- Mandatory or voluntary participation.
- Daily, weekly, monthly, quarterly, annual, one-time or event-triggered schedules.
- Due dates and grace periods.
- Late penalties.
- Eligible member categories.
- Fund destination.
- Payment channels.
- Approval rules.
- Start and end dates.

Separate contribution plans, member obligations, actual payments and accounting entries.

## 5. Financial activity templates

### Savings

Individual or collective savings, deposits, withdrawals, locked savings, shares and interest.

### Table banking

Loan applications, eligibility, guarantors, approvals, disbursements, interest, repayment schedules and arrears.

### Merry-go-round

Contribution cycles, recipient rotation, payout schedules, missed payments and payout history.

### Welfare and funeral assistance

Monthly welfare contributions, funeral events, medical emergencies, event-triggered contributions, eligibility and assistance payouts.

### Other activities

Education, investment, land, development, church projects, asset acquisition and emergency funds.

All templates must use a shared financial engine.

## 6. Financial architecture

Implement double-entry accounting using a chart of accounts, journal entries and journal lines.

Each group should have independently configured funds, such as:

- Savings fund.
- Table banking fund.
- Funeral welfare fund.
- Development fund.
- General fund.

Required controls:

- Balanced accounting entries.
- Reversal instead of deletion.
- Transaction references.
- Maker-checker approvals.
- Reconciliation.
- Period closing.
- Immutable audit history.

Distinguish personal savings liabilities, group-owned funds, loan receivables and actual cash balances.

## 7. Member management and group administration

Member profiles may include:

- Full name and member number.
- Phone number and optional email.
- Optional profile photograph.
- Date joined and membership category.
- Emergency contact and beneficiary information, where needed.
- Membership status and financial participation history.

Support invitations, applications, approvals, suspension, resignation, expulsion under group rules, member death, category changes and exit settlement.

A member leaving a group must not cause historical transactions to disappear. Collect only personal information that is necessary for the group's purposes.

## 8. User roles and permissions

Suggested roles:

- Chairperson.
- Secretary.
- Treasurer.
- Accountant.
- Loan officer.
- Welfare officer.
- Committee member.
- Ordinary member.
- Auditor.
- Platform administrator.

Permissions must be configurable and scoped to each group. Sensitive actions should support maker-checker approval. Platform administrators should not automatically be able to alter group financial records.

## 9. Application interfaces

### Member application

- Home dashboard.
- My groups.
- Contributions.
- Savings.
- Loans.
- Merry-go-round.
- Welfare.
- Transactions and statements.
- Notifications and announcements.
- Documents.
- Profile and settings.

Members who belong to several groups should be able to switch between them.

### Group administrator dashboard

- Overview.
- Members.
- Activities and configuration.
- Contribution plans.
- Collections.
- Savings.
- Loans.
- Merry-go-round.
- Welfare.
- Finance and accounts.
- Approvals.
- Meetings and attendance.
- Communication.
- Reports.
- Documents.
- Settings.

### Platform super-administrator

- Registered groups and users.
- Subscription management.
- Payment integration monitoring.
- Failed transaction monitoring.
- Customer support.
- Global templates and feature activation.
- System audit logs.
- Platform analytics.

## 10. Kenyan payment integration

Support:

- M-Pesa through an appropriately authorized integration provider.
- Airtel Money through supported providers.
- Bank transfers.
- Cash receipts recorded by authorized officials.

### Payment workflow

1. Member selects an outstanding contribution.
2. Application displays the amount and payment instructions.
3. Member initiates payment.
4. Payment provider processes the transaction.
5. A callback or reconciliation process confirms payment.
6. System matches payment to the member and contribution.
7. Financial ledger is updated.
8. Member receives confirmation.

Do not mark a payment successful merely because the member clicked Pay. Use unique payment references, idempotent callback handling and reconciliation to prevent duplicate entries.

Initially, the application should manage financial records and initiate or reconcile payments through appropriately authorized providers. It should not hold group money in a Jumuika-controlled wallet or pool funds in its own bank account without appropriate regulatory advice and authorization.

## 11. Technical architecture

Recommended stack:

| Component | Recommendation |
|---|---|
| Frontend | React + TypeScript |
| UI | Tailwind CSS + component library |
| PWA | Service Worker + Web App Manifest |
| Backend | Node.js + NestJS |
| Database | PostgreSQL |
| Database access | Prisma or Drizzle |
| Authentication | Secure session/token architecture |
| Background jobs | Redis + BullMQ |
| File storage | S3-compatible object storage |
| Notifications | Web Push, SMS and email |
| Hosting | Managed cloud infrastructure |
| Monitoring | Application logs and error monitoring |

Use a modular backend rather than one large collection of unrelated endpoints. PostgreSQL is suitable for relational integrity, transactions, constraints and financial reporting.

### PWA requirements

- Installable on supported mobile and desktop platforms.
- Responsive interface.
- Home-screen icon.
- Offline viewing of previously loaded information.
- Ability to queue selected non-financial actions for synchronization.
- Push notifications where supported and permitted.
- Fast loading on slower mobile connections.
- Automatic application updates.

Offline mode must not authorize payments, loan approvals, withdrawals or posted ledger transactions. These must be validated by the server.

## 12. Initial database entities

| Entity/table | Purpose |
|---|---|
| `users` | Authentication accounts |
| `groups` | Registered groups |
| `group_settings` | Group configurations |
| `group_members` | Membership records |
| `roles` | Group roles |
| `permissions` | Access control |
| `group_activities` | Enabled group activities |
| `contribution_plans` | Contribution rules |
| `contribution_obligations` | Amounts members owe |
| `contributions` | Recorded contributions |
| `financial_funds` | Savings, welfare and other funds |
| `financial_accounts` | Chart of accounts |
| `journal_entries` | Accounting transactions |
| `journal_lines` | Debit and credit entries |
| `payment_transactions` | External payment records |
| `savings_accounts` | Member savings arrangements |
| `loan_products` | Configurable loan rules |
| `loan_applications` | Loan applications |
| `loans` | Approved loans |
| `loan_repayments` | Repayment records |
| `merry_go_round_cycles` | Rotation cycles |
| `merry_go_round_payouts` | Recipient and payout records |
| `welfare_schemes` | Welfare configurations |
| `welfare_events` | Funeral or emergency events |
| `welfare_benefits` | Approved assistance |
| `meetings` | Group meetings |
| `attendance` | Meeting attendance |
| `notifications` | Notifications |
| `documents` | Group documents |
| `approvals` | Approval requests |
| `audit_logs` | Audit history |

This is a starting logical model, not a final SQL schema. Additional supporting tables, constraints and relationships will be required.

### Critical financial data separation

Use a shared contribution engine:

- `contribution_plans` describes the rules.
- `contribution_obligations` records what each member is expected to pay.
- `contributions` records actual payments.
- `journal_entries` and `journal_lines` record the accounting effect.

Every financial record should be linked to its group. Database-level tenant isolation must prevent one group from accessing another group's information.

## 13. Reports and financial intelligence

### Member reports

- Personal contribution statement.
- Savings statement.
- Loan statement.
- Payment receipts.
- Outstanding balances.
- Welfare participation.
- Annual financial summary.

### Group reports

- Member contribution performance.
- Monthly collections.
- Outstanding contributions.
- Savings balances.
- Loan portfolio and arrears.
- Interest income.
- Merry-go-round payout history.
- Welfare fund statement.
- Funeral assistance expenditure.
- Income and expenditure statement.
- Balance sheet where appropriate.
- Cash flow statement.
- Trial balance.
- General ledger.
- Bank and M-Pesa reconciliation.

Support PDF and Excel exports. Provide historical, as-at-date reporting so officials can establish a fund balance at a past date.

## 14. Security, trust and regulatory compliance

Recommended controls:

- Two-factor authentication for privileged accounts.
- Secure password storage.
- Encryption in transit and at rest.
- Tenant isolation.
- Role-based permissions.
- Audit logs.
- Maker-checker approvals.
- Secure payment callbacks.
- Session management.
- Backups and disaster recovery.
- Suspicious transaction monitoring.
- Data export and account closure processes.

### Kenyan legal considerations

**Data protection:** Design around the Kenya Data Protection Act, including lawful processing, transparency, data minimization, security and applicable registration requirements. Confirm whether the platform and customer groups must register with the ODPC as data controllers, processors or both.

**Payment services:** Use appropriately authorized payment providers. Avoid unintentionally operating an unlicensed payment intermediary by collecting and holding funds for multiple groups.

**SACCO and group registration:** Not every chama is a SACCO. Determine each customer's legal category and assess applicable SASRA requirements for regulated SACCO activities. Other groups may fall under different registration frameworks.

Obtain advice from a Kenyan financial-services lawyer before commercial launch. Funeral assistance should be treated as a welfare benefit governed by group rules, not automatically marketed as insurance.

## 15. Business model

A freemium SaaS model is recommended. These are indicative prices for market testing, not established market rates.

| Plan | Monthly price | Target customer |
|---|---:|---|
| Starter | Free | Small informal groups |
| Basic | KSh 300 | Small chamas |
| Standard | KSh 750 | Active savings and welfare groups |
| Premium | KSh 1,500 | Larger multi-activity groups |
| Enterprise | Custom | Associations and organizations |

Additional revenue opportunities:

- SMS notification bundles.
- Premium financial reports.
- Document storage upgrades.
- Advanced accounting.
- Custom branding.
- Organization-wide administration.
- API access and integrations.

A predictable subscription may be easier for groups to understand than a percentage charge on every contribution.

## 16. Development roadmap

| Phase | Scope |
|---|---|
| 1 – Foundation | PWA, authentication, groups, members, roles and permissions |
| 2 – Finance | Contributions, obligations, funds, ledger, receipts and reports |
| 3 – Activities | Savings, table banking, loans, merry-go-round and welfare |
| 4 – Integrations | M-Pesa, reconciliation, SMS, push notifications and meetings |
| 5 – Advanced platform | Advanced accounting, organization management, subscriptions and analytics |

A preliminary estimate for a small competent team is approximately 19 weeks, subject to scope, integration approvals, testing and regulatory review.

## 17. Pilot testing

Pilot with five different groups:

1. A basic savings chama.
2. A table banking group.
3. A merry-go-round group.
4. A funeral welfare group.
5. A group combining multiple activities.

The mixed-activity group is particularly important because it validates the central configurable architecture.

## 18. Product differentiation

The five main competitive advantages should be:

1. **Any group, any structure:** Groups configure their own activities and financial rules.
2. **Multiple activities:** Savings, welfare and table banking can operate simultaneously.
3. **Financial transparency:** Members can independently view obligations, payments and statements.
4. **Flexible contribution engine:** Administrators change schedules, amounts and penalties without developer intervention.
5. **Group portability:** Members belong to multiple groups using one account.

## 19. Final product positioning

**JUMUIKA – The operating system for Kenyan groups.**

*One platform. Every group. Every contribution. Every goal.*

The long-term objective is to provide one configurable platform that can manage almost any membership-based group, its activities, contributions, financial operations and administration.

**Core architectural decision:** One configurable group platform, one reusable financial engine, multiple specialized activity modules.
