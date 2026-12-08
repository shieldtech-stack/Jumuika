import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireGroupAccess, AuthedRequest, canManage, getMembership } from "../../middleware/auth.js";
import { postJournalEntry, creditAccountForFundType } from "../ledger/service.js";

export const contributionsRouter = Router();

function currentPeriod(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function makeRef(prefix: string) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

const planSchema = z.object({
  name: z.string().min(2),
  purpose: z.string().optional(),
  fundId: z.string().min(1),
  amount: z.number().int().positive(),
  amountType: z.enum(["FIXED", "VARIABLE"]).default("FIXED"),
  frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "ANNUAL", "ONE_TIME", "EVENT"]).default("MONTHLY"),
  dueDay: z.string().optional(),
  graceDays: z.number().int().min(0).default(0),
  penaltyAmount: z.number().int().min(0).default(0),
  isMandatory: z.boolean().default(true),
});

contributionsRouter.get("/:groupId/contribution-plans", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const plans = await prisma.contributionPlan.findMany({
      where: { groupId },
      include: { fund: true, _count: { select: { obligations: true, contributions: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json({ plans });
  } catch (err) { next(err); }
});
const planUpdateSchema = z.object({
  name: z.string().min(2).optional(),
  purpose: z.string().optional().nullable(),
  amount: z.number().int().positive().optional(),
  amountType: z.enum(["FIXED", "VARIABLE"]).optional(),
  frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "ANNUAL", "ONE_TIME", "EVENT"]).optional(),
  dueDay: z.string().optional().nullable(),
  graceDays: z.number().int().min(0).optional(),
  penaltyAmount: z.number().int().min(0).optional(),
  isMandatory: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

contributionsRouter.patch("/:groupId/contribution-plans/:planId", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const planId = String(req.params.planId);
    const data = planUpdateSchema.parse(req.body);
    const existing = await prisma.contributionPlan.findFirst({ where: { id: planId, groupId } });
    if (!existing) return res.status(404).json({ error: "Contribution plan not found" });
    const plan = await prisma.contributionPlan.update({
      where: { id: planId },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.purpose !== undefined ? { purpose: data.purpose?.trim() || null } : {}),
        ...(data.amount !== undefined ? { amount: data.amount } : {}),
        ...(data.amountType !== undefined ? { amountType: data.amountType } : {}),
        ...(data.frequency !== undefined ? { frequency: data.frequency } : {}),
        ...(data.dueDay !== undefined ? { dueDay: data.dueDay?.trim() || null } : {}),
        ...(data.graceDays !== undefined ? { graceDays: data.graceDays } : {}),
        ...(data.penaltyAmount !== undefined ? { penaltyAmount: data.penaltyAmount } : {}),
        ...(data.isMandatory !== undefined ? { isMandatory: data.isMandatory } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
      include: { fund: true },
    });
    await prisma.auditLog.create({
      data: { groupId, actorId: req.user!.id, action: "CONTRIBUTION_PLAN_UPDATED", entityType: "ContributionPlan", entityId: plan.id, metadata: JSON.stringify(data) },
    });
    res.json({ plan });
  } catch (err) { next(err); }
});

contributionsRouter.post("/:groupId/contribution-plans", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const data = planSchema.parse(req.body);
    const fund = await prisma.financialFund.findFirst({ where: { id: data.fundId, groupId } });
    if (!fund) return res.status(400).json({ error: "Invalid fund for this group" });
    const plan = await prisma.contributionPlan.create({
      data: {
        groupId,
        fundId: data.fundId,
        name: data.name.trim(),
        purpose: data.purpose?.trim() || null,
        amount: data.amount,
        amountType: data.amountType,
        frequency: data.frequency,
        dueDay: data.dueDay?.trim() || null,
        graceDays: data.graceDays,
        penaltyAmount: data.penaltyAmount,
        isMandatory: data.isMandatory,
      },
      include: { fund: true },
    });
    await prisma.auditLog.create({
      data: { groupId, actorId: req.user!.id, action: "CONTRIBUTION_PLAN_CREATED", entityType: "ContributionPlan", entityId: plan.id, metadata: JSON.stringify({ name: plan.name, amount: plan.amount, fundId: plan.fundId }) },
    });
    res.status(201).json({ plan });
  } catch (err) { next(err); }
});

contributionsRouter.get("/:groupId/obligations", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const period = (req.query.period as string) || currentPeriod();
    // Ensure obligations exist for all active members for active plans for this period (MVP convenience)
    const [members, plans] = await Promise.all([
      prisma.groupMember.findMany({ where: { groupId, status: "ACTIVE" }, select: { id: true } }),
      prisma.contributionPlan.findMany({ where: { groupId, isActive: true }, select: { id: true, amount: true, amountType: true, isMandatory: true } }),
    ]);
    for (const plan of plans) {
      for (const m of members) {
        await prisma.contributionObligation.upsert({
          where: { planId_memberId_periodLabel: { planId: plan.id, memberId: m.id, periodLabel: period } },
          update: {},
          create: { groupId, planId: plan.id, memberId: m.id, periodLabel: period, amountDue: plan.amountType === "FIXED" ? plan.amount : 0, status: "DUE" },
        });
      }
    }
    const obligations = await prisma.contributionObligation.findMany({
      where: { groupId, periodLabel: period },
      include: {
        plan: { include: { fund: true } },
        member: { include: { user: { select: { id: true, name: true, phone: true } } } },
      },
      orderBy: [{ plan: { name: "asc" } }, { member: { user: { name: "asc" } } }],
    });
    res.json({ period, obligations });
  } catch (err) { next(err); }
});

const manualContributionSchema = z.object({
  memberId: z.string().min(1),
  planId: z.string().min(1),
  amount: z.number().int().positive(),
  channel: z.enum(["CASH", "MPESA_MANUAL", "BANK", "AIRTEL_MANUAL"]).default("CASH"),
  reference: z.string().optional(),
  externalRef: z.string().optional(),
  occurredAt: z.string().optional(),
  notes: z.string().optional(),
  periodLabel: z.string().optional(),
});

contributionsRouter.post("/:groupId/contributions/manual", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const data = manualContributionSchema.parse(req.body);
    const occurredAt = data.occurredAt ? new Date(data.occurredAt) : new Date();
    if (Number.isNaN(occurredAt.getTime())) return res.status(400).json({ error: "Invalid occurredAt date" });
    const periodLabel = data.periodLabel || currentPeriod(occurredAt);

    const [plan, member, group] = await Promise.all([
      prisma.contributionPlan.findFirst({ where: { id: data.planId, groupId }, include: { fund: true } }),
      prisma.groupMember.findFirst({ where: { id: data.memberId, groupId }, include: { user: true } }),
      prisma.group.findUnique({ where: { id: groupId } }),
    ]);
    if (!plan) return res.status(400).json({ error: "Invalid contribution plan" });
    if (!member) return res.status(400).json({ error: "Invalid member" });
    if (member.status !== "ACTIVE") return res.status(400).json({ error: "Member is not active. Reactivate the member before recording contributions." });
    if (!plan.isActive) return res.status(400).json({ error: "Contribution plan is inactive" });
    if (!group) return res.status(404).json({ error: "Group not found" });
    if (group.booksClosedThrough && occurredAt <= group.booksClosedThrough) {
      return res.status(400).json({ error: `Books are closed through ${group.booksClosedThrough.toISOString().slice(0, 10)}. Choose a later date.` });
    }

    const reference = (data.reference?.trim() || makeRef("MAN")).toUpperCase();
    const existingRef = await prisma.paymentTransaction.findUnique({ where: { groupId_reference: { groupId, reference } } });
    if (existingRef) return res.status(409).json({ error: "Reference already used in this group" });

    const result = await prisma.$transaction(async (tx) => {
      // Ensure obligation exists
      const obligation = await tx.contributionObligation.upsert({
        where: { planId_memberId_periodLabel: { planId: plan.id, memberId: member.id, periodLabel } },
        update: {},
        create: { groupId, planId: plan.id, memberId: member.id, periodLabel, amountDue: plan.amountType === "FIXED" ? plan.amount : data.amount, status: "DUE" },
      });

      const payment = await tx.paymentTransaction.create({
        data: {
          groupId,
          memberId: member.id,
          channel: data.channel,
          direction: "INBOUND",
          amount: data.amount,
          currency: group.currency,
          reference,
          externalRef: data.externalRef?.trim() || null,
          status: "CONFIRMED",
          narration: data.notes?.trim() || `${plan.name} - ${member.user.name}`,
          recordedById: req.user!.id,
          occurredAt,
        },
      });

      const contribution = await tx.contribution.create({
        data: {
          groupId,
          planId: plan.id,
          memberId: member.id,
          obligationId: obligation.id,
          paymentTransactionId: payment.id,
          amount: data.amount,
          source: data.channel === "CASH" ? "MANUAL" : data.channel.startsWith("MPESA") ? "MPESA" : "BANK",
          reference,
          status: "CONFIRMED",
          notes: data.notes?.trim() || null,
          recordedById: req.user!.id,
          occurredAt,
        },
      });

      // Double-entry posting: Dr Cash/Bank/M-Pesa, Cr fund liability/income account
      const fundLiability = await tx.financialAccount.findFirst({
        where: { groupId, fundId: plan.fundId, type: "LIABILITY", isActive: true },
        orderBy: { code: "asc" },
      });
      const creditCode = fundLiability?.code || creditAccountForFundType(plan.fund.type);
      const entryCount = await tx.journalEntry.count({ where: { groupId } });
      const entryNo = `JE-${String(entryCount + 1).padStart(4, "0")}`;
      const journal = await postJournalEntry(tx, {
        groupId,
        entryNo,
        date: occurredAt,
        description: `${plan.name} - ${member.user.name} (${data.channel})`,
        sourceType: "CONTRIBUTION",
        sourceId: contribution.id,
        postedById: req.user!.id,
        contributionId: contribution.id,
        lines: [
          { accountCode: "1000", fundId: plan.fundId, memberId: member.id, debit: data.amount, credit: 0, memo: "Cash/Bank/M-Pesa received" },
          { accountCode: creditCode, fundId: plan.fundId, memberId: member.id, debit: 0, credit: data.amount, memo: `${plan.fund.name} credited` },
        ],
      });

      // Update obligation
      const newPaid = obligation.amountPaid + data.amount;
      const newStatus = newPaid >= obligation.amountDue && obligation.amountDue > 0 ? "PAID" : newPaid > 0 ? "PARTIAL" : "DUE";
      const updatedObligation = await tx.contributionObligation.update({
        where: { id: obligation.id },
        data: { amountPaid: newPaid, status: newStatus },
      });

      await tx.auditLog.create({
        data: {
          groupId,
          actorId: req.user!.id,
          action: "CONTRIBUTION_RECORDED_MANUAL",
          entityType: "Contribution",
          entityId: contribution.id,
          metadata: JSON.stringify({ amount: data.amount, channel: data.channel, reference, planId: plan.id, memberId: member.id, periodLabel }),
        },
      });

      return { contribution, payment, journal, obligation: updatedObligation };
    });

    res.status(201).json(result);
  } catch (err) { next(err); }
});

contributionsRouter.get("/:groupId/contributions", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const mine = req.query.mine === "true";
    const memberIdFilter = mine ? getMembership(req).id : (req.query.memberId as string | undefined);
    const contributions = await prisma.contribution.findMany({
      where: { groupId, ...(memberIdFilter ? { memberId: memberIdFilter } : {}) },
      include: {
        plan: { include: { fund: true } },
        member: { include: { user: { select: { id: true, name: true, phone: true } } } },
        payment: true,
        journalEntry: { select: { id: true, entryNo: true } },
      },
      orderBy: { occurredAt: "desc" },
      take: 200,
    });
    res.json({ contributions });
  } catch (err) { next(err); }
});

const reverseSchema = z.object({
  reason: z.string().min(3),
});

contributionsRouter.post("/:groupId/contributions/:contributionId/reverse", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const contributionId = String(req.params.contributionId);
    const data = reverseSchema.parse(req.body);

    const contribution = await prisma.contribution.findFirst({
      where: { id: contributionId, groupId },
      include: { payment: true, journalEntry: { include: { lines: true } }, obligation: true, plan: { include: { fund: true } }, member: { include: { user: true } } },
    }) as any;
    if (!contribution) return res.status(404).json({ error: "Contribution not found" });
    if (contribution.status === "REVERSED") return res.status(409).json({ error: "Contribution already reversed" });
    const originalEntry = contribution.journalEntry;
    if (!originalEntry) return res.status(400).json({ error: "Contribution has no journal entry to reverse" });
    if (originalEntry.reversalOfId) return res.status(409).json({ error: "This entry is already a reversal" });
    const existingReversal = await prisma.journalEntry.findUnique({ where: { reversalOfId: originalEntry.id } });
    if (existingReversal) return res.status(409).json({ error: "Journal entry already reversed" });

    const now = new Date();
    const group = await prisma.group.findUnique({ where: { id: groupId }, select: { booksClosedThrough: true } });
    if (group?.booksClosedThrough && now <= group.booksClosedThrough) {
      return res.status(400).json({ error: `Books are closed through ${group.booksClosedThrough.toISOString().slice(0, 10)}. Reopen books before reversing this entry.` });
    }

    const result = await prisma.$transaction(async (tx) => {
      const entryCount = await tx.journalEntry.count({ where: { groupId } });
      const entryNo = `JE-${String(entryCount + 1).padStart(4, "0")}`;

      // Create reversing journal entry (swap debits/credits)
      const reversal = await tx.journalEntry.create({
        data: {
          groupId,
          entryNo,
          date: now,
          description: `REVERSAL: ${originalEntry.description} (${data.reason.trim()})`,
          sourceType: "REVERSAL",
          sourceId: contribution.id,
          postedById: req.user!.id,
          status: "POSTED",
          reversalOfId: originalEntry.id,
          lines: {
            create: originalEntry.lines.map((l: any) => ({
              accountId: l.accountId,
              fundId: l.fundId,
              memberId: l.memberId,
              debit: l.credit,
              credit: l.debit,
              memo: `Reversal of ${originalEntry.entryNo}`,
            })),
          },
        },
        include: { lines: { include: { account: true, fund: true } } },
      });

      await tx.journalEntry.update({ where: { id: originalEntry.id }, data: { status: "REVERSED" } });
      await tx.contribution.update({ where: { id: contribution.id }, data: { status: "REVERSED" } });
      if (contribution.paymentTransactionId) {
        await tx.paymentTransaction.update({ where: { id: contribution.paymentTransactionId }, data: { status: "REVERSED" } });
      }

      let updatedObligation = null;
      if (contribution.obligationId) {
        const ob = await tx.contributionObligation.findUnique({ where: { id: contribution.obligationId } });
        if (ob) {
          const newPaid = Math.max(0, ob.amountPaid - contribution.amount);
          const newStatus = newPaid <= 0 ? "DUE" : (ob.amountDue > 0 && newPaid >= ob.amountDue ? "PAID" : "PARTIAL");
          updatedObligation = await tx.contributionObligation.update({ where: { id: ob.id }, data: { amountPaid: newPaid, status: newStatus } });
        }
      }

      await tx.auditLog.create({
        data: {
          groupId,
          actorId: req.user!.id,
          action: "CONTRIBUTION_REVERSED",
          entityType: "Contribution",
          entityId: contribution.id,
          metadata: JSON.stringify({ reason: data.reason.trim(), amount: contribution.amount, reference: contribution.reference, reversalEntryNo: entryNo }),
        },
      });

      return { reversal, obligation: updatedObligation };
    });

    res.json({ ok: true, ...result });
  } catch (err) { next(err); }
});

contributionsRouter.get("/:groupId/contributions/:contributionId", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const contributionId = String(req.params.contributionId);
    const contribution = await prisma.contribution.findFirst({
      where: { id: contributionId, groupId },
      include: {
        plan: { include: { fund: true } },
        member: { include: { user: { select: { id: true, name: true, phone: true } } } },
        payment: true,
        journalEntry: { include: { lines: { include: { account: true, fund: true } } } },
        obligation: true,
      },
    });
    if (!contribution) return res.status(404).json({ error: "Contribution not found" });
    res.json({ contribution });
  } catch (err) { next(err); }
});



