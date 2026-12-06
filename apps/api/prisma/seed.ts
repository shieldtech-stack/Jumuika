import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function currentPeriod(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

async function main() {
  // Clean existing dev data (safe for local SQLite dev db)
  await prisma.auditLog.deleteMany();
  await prisma.journalLine.deleteMany();
  await prisma.journalEntry.deleteMany();
  await prisma.contribution.deleteMany();
  await prisma.paymentTransaction.deleteMany();
  await prisma.contributionObligation.deleteMany();
  await prisma.contributionPlan.deleteMany();
  await prisma.financialAccount.deleteMany();
  await prisma.financialFund.deleteMany();
  await prisma.groupActivity.deleteMany();
  await prisma.groupMember.deleteMany();
  await prisma.role.deleteMany();
  await prisma.group.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash("password123", 10);

  const wanjiku = await prisma.user.create({
    data: { name: "Wanjiku Kamau", phone: "0712345678", email: "wanjiku@example.com", passwordHash },
  });
  const peter = await prisma.user.create({
    data: { name: "Peter Mwangi", phone: "0722000001", email: "peter@example.com", passwordHash },
  });
  const mary = await prisma.user.create({
    data: { name: "Mary Njeri", phone: "0722000002", email: "mary@example.com", passwordHash },
  });

  const group = await prisma.group.create({
    data: {
      name: "Upendo Community Group",
      location: "Kasarani, Nairobi",
      registrationType: "Self-Help Group (Social Services)",
      paybill: "522533",
      accountPrefix: "UPENDO",
      currency: "KES",
    },
  });

  const [adminRole, treasurerRole, secretaryRole, memberRole] = await Promise.all([
    prisma.role.create({ data: { groupId: group.id, name: "Admin", isSystem: true, permissions: JSON.stringify(["*"]) } }),
    prisma.role.create({ data: { groupId: group.id, name: "Treasurer", isSystem: true, permissions: JSON.stringify(["finance.*", "members.read", "reports.read", "approvals.*"]) } }),
    prisma.role.create({ data: { groupId: group.id, name: "Secretary", isSystem: true, permissions: JSON.stringify(["members.*", "meetings.*", "reports.read"]) } }),
    prisma.role.create({ data: { groupId: group.id, name: "Member", isSystem: true, permissions: JSON.stringify(["self.read", "self.pay"]) } }),
  ]);

  const [generalFund, savingsFund, welfareFund] = await Promise.all([
    prisma.financialFund.create({ data: { groupId: group.id, name: "General Fund", type: "GENERAL" } }),
    prisma.financialFund.create({ data: { groupId: group.id, name: "Savings Fund", type: "SAVINGS" } }),
    prisma.financialFund.create({ data: { groupId: group.id, name: "Welfare Fund", type: "WELFARE" } }),
  ]);

  await prisma.financialAccount.createMany({
    data: [
      { groupId: group.id, code: "1000", name: "Cash / Bank / M-Pesa", type: "ASSET", normalSide: "DEBIT", isSystem: true },
      { groupId: group.id, code: "1100", name: "Loans Receivable", type: "ASSET", normalSide: "DEBIT", isSystem: true, fundId: generalFund.id },
      { groupId: group.id, code: "2000", name: "Members Savings Liability", type: "LIABILITY", normalSide: "CREDIT", isSystem: true, fundId: savingsFund.id },
      { groupId: group.id, code: "2100", name: "Welfare Fund Balance", type: "LIABILITY", normalSide: "CREDIT", isSystem: true, fundId: welfareFund.id },
      { groupId: group.id, code: "2200", name: "General Fund Balance", type: "LIABILITY", normalSide: "CREDIT", isSystem: true, fundId: generalFund.id },
      { groupId: group.id, code: "3000", name: "Accumulated Surplus", type: "EQUITY", normalSide: "CREDIT", isSystem: true },
      { groupId: group.id, code: "4000", name: "Contributions Income", type: "INCOME", normalSide: "CREDIT", isSystem: true },
      { groupId: group.id, code: "4100", name: "Penalties & Fees Income", type: "INCOME", normalSide: "CREDIT", isSystem: true },
      { groupId: group.id, code: "5000", name: "Welfare Expenses / Payouts", type: "EXPENSE", normalSide: "DEBIT", isSystem: true, fundId: welfareFund.id },
      { groupId: group.id, code: "5100", name: "Operating Expenses", type: "EXPENSE", normalSide: "DEBIT", isSystem: true, fundId: generalFund.id },
    ],
  });

  await prisma.groupActivity.createMany({
    data: [
      { groupId: group.id, key: "SAVINGS", name: "Savings", isEnabled: true },
      { groupId: group.id, key: "LOANS", name: "Table Banking / Loans", isEnabled: false },
      { groupId: group.id, key: "MERRY_GO_ROUND", name: "Merry-Go-Round", isEnabled: false },
      { groupId: group.id, key: "WELFARE", name: "Welfare / Funeral", isEnabled: true },
      { groupId: group.id, key: "DEVELOPMENT", name: "Development Projects", isEnabled: false },
    ],
  });

  const m1 = await prisma.groupMember.create({ data: { groupId: group.id, userId: wanjiku.id, roleId: adminRole.id, memberNo: "UPENDO-001", status: "ACTIVE" } });
  const m2 = await prisma.groupMember.create({ data: { groupId: group.id, userId: peter.id, roleId: treasurerRole.id, memberNo: "UPENDO-002", status: "ACTIVE" } });
  const m3 = await prisma.groupMember.create({ data: { groupId: group.id, userId: mary.id, roleId: memberRole.id, memberNo: "UPENDO-003", status: "ACTIVE" } });

  const savingsPlan = await prisma.contributionPlan.create({
    data: { groupId: group.id, fundId: savingsFund.id, name: "Monthly Savings", purpose: "Member savings", amount: 1000, frequency: "MONTHLY", dueDay: "5th", graceDays: 3, penaltyAmount: 100, isMandatory: true },
  });
  const welfarePlan = await prisma.contributionPlan.create({
    data: { groupId: group.id, fundId: welfareFund.id, name: "Monthly Welfare", purpose: "Funeral & emergency welfare", amount: 200, frequency: "MONTHLY", dueDay: "5th", graceDays: 3, penaltyAmount: 50, isMandatory: true },
  });

  const period = currentPeriod();
  for (const plan of [savingsPlan, welfarePlan]) {
    for (const member of [m1, m2, m3]) {
      await prisma.contributionObligation.create({
        data: { groupId: group.id, planId: plan.id, memberId: member.id, periodLabel: period, amountDue: plan.amount, status: "DUE" },
      });
    }
  }

  // Record a sample manual contribution (Wanjiku paid welfare) with double-entry
  const occurredAt = new Date();
  const ref = `SEED-${Date.now().toString(36).toUpperCase()}`;
  const payment = await prisma.paymentTransaction.create({
    data: { groupId: group.id, memberId: m1.id, channel: "CASH", direction: "INBOUND", amount: 200, currency: "KES", reference: ref, status: "CONFIRMED", narration: "Monthly Welfare - Wanjiku Kamau (seed)", recordedById: wanjiku.id, occurredAt },
  });
  const obligation = await prisma.contributionObligation.findFirst({ where: { groupId: group.id, planId: welfarePlan.id, memberId: m1.id, periodLabel: period } });
  const contribution = await prisma.contribution.create({
    data: { groupId: group.id, planId: welfarePlan.id, memberId: m1.id, obligationId: obligation?.id, paymentTransactionId: payment.id, amount: 200, source: "MANUAL", reference: ref, status: "CONFIRMED", notes: "Seeded sample payment", recordedById: wanjiku.id, occurredAt },
  });
  const cashAcc = await prisma.financialAccount.findFirstOrThrow({ where: { groupId: group.id, code: "1000" } });
  const welfareLiab = await prisma.financialAccount.findFirstOrThrow({ where: { groupId: group.id, code: "2100" } });
  const je = await prisma.journalEntry.create({
    data: {
      groupId: group.id, contributionId: contribution.id, entryNo: "JE-0001", date: occurredAt,
      description: "Monthly Welfare - Wanjiku Kamau (CASH)", sourceType: "CONTRIBUTION", sourceId: contribution.id, postedById: wanjiku.id, status: "POSTED",
      lines: { create: [
        { accountId: cashAcc.id, fundId: welfareFund.id, memberId: m1.id, debit: 200, credit: 0, memo: "Cash received" },
        { accountId: welfareLiab.id, fundId: welfareFund.id, memberId: m1.id, debit: 0, credit: 200, memo: "Welfare fund credited" },
      ] }
    }
  });
  if (obligation) {
    await prisma.contributionObligation.update({ where: { id: obligation.id }, data: { amountPaid: 200, status: "PAID" } });
  }

  await prisma.auditLog.create({ data: { groupId: group.id, actorId: wanjiku.id, action: "SEED_COMPLETE", entityType: "System", metadata: JSON.stringify({ period }) } });

  console.log("Seed complete.");
  console.log("Demo login: phone=0712345678 password=password123");
  console.log(`Group: ${group.name} (${group.id})`);
  console.log(`Period: ${period}`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });
