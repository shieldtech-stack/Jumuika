import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireGroupAccess, getMembership } from "../../middleware/auth.js";

export const dashboardRouter = Router();

function currentPeriod(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

dashboardRouter.get("/:groupId/dashboard", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const period = (req.query.period as string) || currentPeriod();
    const membership = getMembership(req);

    const [group, membersCount, plans, recentContributions, obligations, cashAccount, funds] = await Promise.all([
      prisma.group.findUnique({ where: { id: groupId }, include: { activities: true } }),
      prisma.groupMember.count({ where: { groupId, status: "ACTIVE" } }),
      prisma.contributionPlan.findMany({ where: { groupId, isActive: true }, include: { fund: true }, orderBy: { name: "asc" } }),
      prisma.contribution.findMany({
        where: { groupId },
        include: { plan: true, member: { include: { user: { select: { name: true } } } } },
        orderBy: { occurredAt: "desc" },
        take: 10,
      }),
      prisma.contributionObligation.findMany({
        where: { groupId, periodLabel: period },
        include: { plan: true, member: { include: { user: { select: { id: true, name: true } } } } },
      }),
      prisma.financialAccount.findFirst({ where: { groupId, code: "1000" }, include: { lines: { select: { debit: true, credit: true } } } }),
      prisma.financialFund.findMany({ where: { groupId, isActive: true }, orderBy: { name: "asc" } }),
    ]);

    const cashBalance = cashAccount ? cashAccount.lines.reduce((s, l) => s + l.debit - l.credit, 0) : 0;

    // Fund balances: sum of credits-debits on liability accounts linked to fund (2000/2100/2200 etc) + any other accounts
    const fundAccounts = await prisma.financialAccount.findMany({
      where: { groupId, fundId: { not: null }, isActive: true },
      include: { lines: { select: { debit: true, credit: true } } },
    });
    const fundBalances = funds.map((f) => {
      const accs = fundAccounts.filter((a) => a.fundId === f.id);
      // For liability/equity/income normal credit accounts, balance = credit - debit; for asset/expense debit.
      let balance = 0;
      for (const a of accs) {
        const debit = a.lines.reduce((s, l) => s + l.debit, 0);
        const credit = a.lines.reduce((s, l) => s + l.credit, 0);
        balance += a.normalSide === "CREDIT" ? (credit - debit) : (debit - credit);
      }
      // Also include asset accounts linked to fund (none in MVP) - handled above.
      return { id: f.id, name: f.name, type: f.type, balance };
    });

    const myObligations = obligations.filter((o) => o.memberId === membership.id);
    const totalDue = myObligations.filter((o) => o.status !== "PAID" && o.status !== "WAIVED").reduce((s, o) => s + Math.max(0, o.amountDue - o.amountPaid), 0);
    const collectedThisPeriod = obligations.reduce((s, o) => s + o.amountPaid, 0);
    const expectedThisPeriod = obligations.reduce((s, o) => s + o.amountDue, 0);
    const now = new Date();
    const overdueCount = obligations.filter((o: any) => {
      if (o.status === "PAID" || o.status === "WAIVED") return false;
      if (o.status === "OVERDUE") return true;
      const due = o.dueDate ? new Date(o.dueDate) : null;
      if (!due) return (o.amountPaid < o.amountDue);
      const graceMs = Math.max(0, Number(o.plan?.graceDays || 0)) * 24 * 60 * 60 * 1000;
      return now.getTime() > (due.getTime() + graceMs) && o.amountPaid < o.amountDue;
    }).length;

    const myContributionsTotal = await prisma.contribution.aggregate({
      where: { groupId, memberId: membership.id, status: "CONFIRMED" },
      _sum: { amount: true },
    });

    res.json({
      group,
      period,
      summary: {
        membersCount,
        plansCount: plans.length,
        cashBalance,
        collectedThisPeriod,
        expectedThisPeriod,
        outstandingThisPeriod: Math.max(0, expectedThisPeriod - collectedThisPeriod),
        myOutstanding: totalDue,
        overdueCount,
        myContributionsTotal: myContributionsTotal._sum.amount || 0,
      },
      fundBalances,
      plans,
      myObligations,
      recentContributions,
    });
  } catch (err) { next(err); }
});
