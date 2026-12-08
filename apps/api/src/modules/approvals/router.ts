import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireGroupAccess, AuthedRequest, canManage, getMembership } from "../../middleware/auth.js";

export const approvalsRouter = Router();

const createApprovalSchema = z.object({
  actionType: z.enum(["CONTRIBUTION_REVERSAL", "JOURNAL_REVERSAL", "MEMBER_STATUS_CHANGE", "MEMBER_ROLE_CHANGE", "BOOKS_CLOSE", "BOOKS_REOPEN"]),
  entityId: z.string().min(1).optional(),
  reason: z.string().trim().min(3).max(500),
  payload: z.record(z.any()).default({}),
});

function parseJson(v: string | null | undefined) {
  if (!v) return null;
  try { return JSON.parse(v); } catch { return v; }
}

const managerRoleNames = ["admin", "treasurer", "chairperson", "secretary", "accountant"];
function isManagerRole(name?: string | null) {
  return !!name && managerRoleNames.includes(name.toLowerCase());
}

async function executeMemberStatusChange(tx: any, args: { groupId: string; actorId: string; memberId: string; status: "ACTIVE"|"SUSPENDED"|"EXITED"; reason: string; }) {
  const existing = await tx.groupMember.findFirst({
    where: { id: args.memberId, groupId: args.groupId },
    include: { role: { select: { name: true } }, user: { select: { id: true, name: true } } },
  });
  if (!existing) throw new Error("Member not found");
  if (existing.status === args.status) throw new Error(`Member is already ${args.status.toLowerCase()}`);
  if (existing.userId === args.actorId && args.status !== "ACTIVE") throw new Error("You cannot suspend or exit your own membership");
  if (args.status !== "ACTIVE" && isManagerRole(existing.role?.name) && existing.status === "ACTIVE") {
    const managers = await tx.groupMember.findMany({ where: { groupId: args.groupId, status: "ACTIVE", role: { name: { in: ["Admin","Treasurer","Chairperson","Secretary","Accountant"] } } }, select: { id: true } });
    if (managers.length <= 1 && managers.some((m: any) => m.id === existing.id)) throw new Error("Cannot suspend/exit the last active group manager");
  }
  const member = await tx.groupMember.update({
    where: { id: existing.id },
    data: { status: args.status, statusReason: args.reason, statusChangedAt: new Date(), statusChangedById: args.actorId },
    include: { user: { select: { id: true, name: true, phone: true, email: true } }, role: { select: { id: true, name: true } } },
  });
  const action = args.status === "SUSPENDED" ? "MEMBER_SUSPENDED" : args.status === "EXITED" ? "MEMBER_EXITED" : "MEMBER_REACTIVATED";
  await tx.auditLog.create({ data: { groupId: args.groupId, actorId: args.actorId, action, entityType: "GroupMember", entityId: member.id, metadata: JSON.stringify({ status: args.status, reason: args.reason, previousStatus: existing.status, via: "APPROVAL" }) } });
  return member;
}

async function executeMemberRoleChange(tx: any, args: { groupId: string; actorId: string; memberId: string; roleId: string | null; reason: string; }) {
  const existing = await tx.groupMember.findFirst({ where: { id: args.memberId, groupId: args.groupId }, include: { role: { select: { name: true } } } });
  if (!existing) throw new Error("Member not found");
  let nextRoleName: string | null = null;
  if (args.roleId) {
    const nextRole = await tx.role.findFirst({ where: { id: args.roleId, groupId: args.groupId }, select: { id: true, name: true } });
    if (!nextRole) throw new Error("Invalid role for this group");
    nextRoleName = nextRole.name;
  }
  if (isManagerRole(existing.role?.name) && existing.status === "ACTIVE" && !isManagerRole(nextRoleName)) {
    const managers = await tx.groupMember.findMany({ where: { groupId: args.groupId, status: "ACTIVE", role: { name: { in: ["Admin","Treasurer","Chairperson","Secretary","Accountant"] } } }, select: { id: true } });
    if (managers.length <= 1 && managers.some((m: any) => m.id === existing.id)) throw new Error("Cannot demote the last active group manager");
  }
  const member = await tx.groupMember.update({
    where: { id: existing.id },
    data: { roleId: args.roleId || null },
    include: { user: { select: { id: true, name: true, phone: true, email: true } }, role: { select: { id: true, name: true } } },
  });
  await tx.auditLog.create({ data: { groupId: args.groupId, actorId: args.actorId, action: "MEMBER_UPDATED", entityType: "GroupMember", entityId: member.id, metadata: JSON.stringify({ roleId: args.roleId || null, reason: args.reason, previousRole: existing.role?.name || null, via: "APPROVAL" }) } });
  return member;
}

async function executeBooksClose(tx: any, args: { groupId: string; actorId: string; booksClosedThrough: string; reason: string; }) {
  const d = new Date(args.booksClosedThrough);
  if (Number.isNaN(d.getTime())) throw new Error("Invalid booksClosedThrough date");
  d.setHours(23, 59, 59, 999);
  const group = await tx.group.update({ where: { id: args.groupId }, data: { booksClosedThrough: d } });
  await tx.auditLog.create({ data: { groupId: args.groupId, actorId: args.actorId, action: "BOOKS_CLOSED", entityType: "Group", entityId: args.groupId, metadata: JSON.stringify({ booksClosedThrough: d.toISOString(), reason: args.reason, via: "APPROVAL" }) } });
  return { group };
}

async function executeBooksReopen(tx: any, args: { groupId: string; actorId: string; reason: string; }) {
  const group = await tx.group.update({ where: { id: args.groupId }, data: { booksClosedThrough: null } });
  await tx.auditLog.create({ data: { groupId: args.groupId, actorId: args.actorId, action: "BOOKS_REOPENED", entityType: "Group", entityId: args.groupId, metadata: JSON.stringify({ reason: args.reason, via: "APPROVAL" }) } });
  return { group };
}

async function executeJournalReversal(tx: any, args: { groupId: string; actorId: string; entryId: string; reason: string; }) {
  const originalEntry = await tx.journalEntry.findFirst({ where: { id: args.entryId, groupId: args.groupId }, include: { lines: true, contribution: true } });
  if (!originalEntry) throw new Error("Journal entry not found");
  if (originalEntry.status === "REVERSED") throw new Error("Journal entry already reversed");
  if (originalEntry.reversalOfId) throw new Error("This entry is already a reversal");
  const existingReversal = await tx.journalEntry.findUnique({ where: { reversalOfId: originalEntry.id } });
  if (existingReversal) throw new Error("Journal entry already reversed");
  const now = new Date();
  const group = await tx.group.findUnique({ where: { id: args.groupId }, select: { booksClosedThrough: true } });
  if (group?.booksClosedThrough && now <= group.booksClosedThrough) {
    throw new Error(`Books are closed through ${group.booksClosedThrough.toISOString().slice(0, 10)}. Reopen books before reversing this entry.`);
  }
  const entryCount = await tx.journalEntry.count({ where: { groupId: args.groupId } });
  const entryNo = `JE-${String(entryCount + 1).padStart(4, "0")}`;
  const reversal = await tx.journalEntry.create({
    data: {
      groupId: args.groupId,
      entryNo,
      date: now,
      description: `REVERSAL: ${originalEntry.description} (${args.reason})`,
      sourceType: "REVERSAL",
      sourceId: originalEntry.contributionId || originalEntry.id,
      postedById: args.actorId,
      status: "POSTED",
      reversalOfId: originalEntry.id,
      lines: { create: originalEntry.lines.map((l: any) => ({ accountId: l.accountId, fundId: l.fundId, memberId: l.memberId, debit: l.credit, credit: l.debit, memo: `Reversal of ${originalEntry.entryNo}` })) },
    },
    include: { lines: { include: { account: true, fund: true } } },
  });
  await tx.journalEntry.update({ where: { id: originalEntry.id }, data: { status: "REVERSED" } });
  if (originalEntry.contributionId) {
    const contribution = await tx.contribution.findUnique({ where: { id: originalEntry.contributionId } });
    if (contribution && contribution.status !== "REVERSED") {
      await tx.contribution.update({ where: { id: contribution.id }, data: { status: "REVERSED" } });
      if ((contribution as any).paymentTransactionId) {
        await tx.paymentTransaction.update({ where: { id: (contribution as any).paymentTransactionId }, data: { status: "REVERSED" } });
      }
      if ((contribution as any).obligationId) {
        const ob = await tx.contributionObligation.findUnique({ where: { id: (contribution as any).obligationId } });
        if (ob) {
          const newPaid = Math.max(0, ob.amountPaid - contribution.amount);
          const newStatus = newPaid <= 0 ? "DUE" : (ob.amountDue > 0 && newPaid >= ob.amountDue ? "PAID" : "PARTIAL");
          await tx.contributionObligation.update({ where: { id: ob.id }, data: { amountPaid: newPaid, status: newStatus } });
        }
      }
      await tx.auditLog.create({ data: { groupId: args.groupId, actorId: args.actorId, action: "CONTRIBUTION_REVERSED", entityType: "Contribution", entityId: contribution.id, metadata: JSON.stringify({ reason: args.reason, amount: contribution.amount, reference: (contribution as any).reference, reversalEntryNo: entryNo, via: "APPROVAL" }) } });
    }
  }
  await tx.auditLog.create({ data: { groupId: args.groupId, actorId: args.actorId, action: "JOURNAL_ENTRY_REVERSED", entityType: "JournalEntry", entityId: originalEntry.id, metadata: JSON.stringify({ reason: args.reason, entryNo: originalEntry.entryNo, reversalEntryNo: entryNo, via: "APPROVAL" }) } });
  return { reversal, entryId: originalEntry.id };
}

async function executeContributionReversal(tx: any, args: { groupId: string; actorId: string; contributionId: string; reason: string; }) {
  const contribution = await tx.contribution.findFirst({
    where: { id: args.contributionId, groupId: args.groupId },
    include: { payment: true, journalEntry: { include: { lines: true } }, obligation: true, plan: { include: { fund: true } }, member: { include: { user: true } } },
  }) as any;
  if (!contribution) throw new Error("Contribution not found");
  if (contribution.status === "REVERSED") throw new Error("Contribution already reversed");
  const originalEntry = contribution.journalEntry;
  if (!originalEntry) throw new Error("Contribution has no journal entry to reverse");
  if (originalEntry.reversalOfId) throw new Error("This entry is already a reversal");
  const existingReversal = await tx.journalEntry.findUnique({ where: { reversalOfId: originalEntry.id } });
  if (existingReversal) throw new Error("Journal entry already reversed");
  const now = new Date();
  const group = await tx.group.findUnique({ where: { id: args.groupId }, select: { booksClosedThrough: true } });
  if (group?.booksClosedThrough && now <= group.booksClosedThrough) {
    throw new Error(`Books are closed through ${group.booksClosedThrough.toISOString().slice(0, 10)}. Reopen books before reversing this entry.`);
  }
  const entryCount = await tx.journalEntry.count({ where: { groupId: args.groupId } });
  const entryNo = `JE-${String(entryCount + 1).padStart(4, "0")}`;
  const reversal = await tx.journalEntry.create({
    data: {
      groupId: args.groupId,
      entryNo,
      date: now,
      description: `REVERSAL: ${originalEntry.description} (${args.reason})`,
      sourceType: "REVERSAL",
      sourceId: contribution.id,
      postedById: args.actorId,
      status: "POSTED",
      reversalOfId: originalEntry.id,
      lines: { create: originalEntry.lines.map((l: any) => ({ accountId: l.accountId, fundId: l.fundId, memberId: l.memberId, debit: l.credit, credit: l.debit, memo: `Reversal of ${originalEntry.entryNo}` })) },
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
  await tx.auditLog.create({ data: { groupId: args.groupId, actorId: args.actorId, action: "CONTRIBUTION_REVERSED", entityType: "Contribution", entityId: contribution.id, metadata: JSON.stringify({ reason: args.reason, amount: contribution.amount, reference: contribution.reference, reversalEntryNo: entryNo, via: "APPROVAL" }) } });
  return { reversal, obligation: updatedObligation, contributionId: contribution.id };
}

async function executeApproval(tx: any, approval: any, actorId: string) {
  const payload = parseJson(approval.payload) || {};
  if (approval.actionType === "CONTRIBUTION_REVERSAL") {
    return executeContributionReversal(tx, { groupId: approval.groupId, actorId, contributionId: approval.entityId, reason: payload.reason || approval.reason });
  }
  if (approval.actionType === "JOURNAL_REVERSAL") {
    return executeJournalReversal(tx, { groupId: approval.groupId, actorId, entryId: approval.entityId, reason: payload.reason || approval.reason });
  }
  if (approval.actionType === "MEMBER_STATUS_CHANGE") {
    return executeMemberStatusChange(tx, { groupId: approval.groupId, actorId, memberId: approval.entityId, status: payload.status, reason: payload.reason || approval.reason });
  }
  if (approval.actionType === "MEMBER_ROLE_CHANGE") {
    return executeMemberRoleChange(tx, { groupId: approval.groupId, actorId, memberId: approval.entityId, roleId: payload.roleId ?? null, reason: payload.reason || approval.reason });
  }
  if (approval.actionType === "BOOKS_CLOSE") {
    return executeBooksClose(tx, { groupId: approval.groupId, actorId, booksClosedThrough: payload.booksClosedThrough, reason: payload.reason || approval.reason });
  }
  if (approval.actionType === "BOOKS_REOPEN") {
    return executeBooksReopen(tx, { groupId: approval.groupId, actorId, reason: payload.reason || approval.reason });
  }
  throw new Error(`Unsupported action type: ${approval.actionType}`);
}

approvalsRouter.get("/:groupId/approvals", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const status = (req.query.status as string | undefined)?.trim();
    const approvals = await (prisma as any).approvalRequest.findMany({
      where: { groupId, ...(status ? { status } : {}) },
      include: { requestedBy: { select: { id: true, name: true, phone: true } }, reviewedBy: { select: { id: true, name: true, phone: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    res.json({ approvals: approvals.map((a: any) => ({ ...a, payload: parseJson(a.payload) })) });
  } catch (err) { next(err); }
});

approvalsRouter.post("/:groupId/approvals", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const data = createApprovalSchema.parse(req.body);

    // basic validation before creating request
    if (data.actionType === "CONTRIBUTION_REVERSAL") {
      if (!data.entityId) return res.status(400).json({ error: "entityId (contributionId) is required" });
      const c = await prisma.contribution.findFirst({ where: { id: data.entityId, groupId }, select: { id: true, status: true } });
      if (!c) return res.status(404).json({ error: "Contribution not found" });
      if (c.status === "REVERSED") return res.status(409).json({ error: "Contribution already reversed" });
    }
    if (data.actionType === "JOURNAL_REVERSAL") {
      if (!data.entityId) return res.status(400).json({ error: "entityId (journalEntryId) is required" });
      const e = await prisma.journalEntry.findFirst({ where: { id: data.entityId, groupId }, select: { id: true, status: true, reversalOfId: true } });
      if (!e) return res.status(404).json({ error: "Journal entry not found" });
      if (e.status === "REVERSED") return res.status(409).json({ error: "Journal entry already reversed" });
      if (e.reversalOfId) return res.status(409).json({ error: "Cannot reverse a reversal entry" });
    }
    if (data.actionType === "MEMBER_STATUS_CHANGE") {
      if (!data.entityId) return res.status(400).json({ error: "entityId (memberId) is required" });
      const status = (data.payload as any)?.status;
      if (!["ACTIVE","SUSPENDED","EXITED"].includes(status)) return res.status(400).json({ error: "payload.status is required" });
      const m = await prisma.groupMember.findFirst({ where: { id: data.entityId, groupId }, select: { id: true } });
      if (!m) return res.status(404).json({ error: "Member not found" });
    }
    if (data.actionType === "MEMBER_ROLE_CHANGE") {
      if (!data.entityId) return res.status(400).json({ error: "entityId (memberId) is required" });
      const roleId = (data.payload as any)?.roleId;
      if (roleId) {
        const role = await prisma.role.findFirst({ where: { id: roleId, groupId }, select: { id: true } });
        if (!role) return res.status(400).json({ error: "Invalid role for this group" });
      }
      const m = await prisma.groupMember.findFirst({ where: { id: data.entityId, groupId }, select: { id: true } });
      if (!m) return res.status(404).json({ error: "Member not found" });
    }
    if (data.actionType === "BOOKS_CLOSE") {
      const d = (data.payload as any)?.booksClosedThrough;
      if (!d || Number.isNaN(new Date(d).getTime())) return res.status(400).json({ error: "payload.booksClosedThrough date is required" });
    }
    if (data.actionType === "BOOKS_REOPEN") {
      // no extra payload required
    }

    const approval = await (prisma as any).approvalRequest.create({
      data: {
        groupId,
        actionType: data.actionType,
        entityType: data.actionType === "CONTRIBUTION_REVERSAL" ? "Contribution" : data.actionType === "JOURNAL_REVERSAL" ? "JournalEntry" : (data.actionType.startsWith("BOOKS_") ? "Group" : "GroupMember"),
        entityId: data.entityId || null,
        payload: JSON.stringify({ ...(data.payload || {}), reason: data.reason }),
        reason: data.reason,
        status: "PENDING",
        requestedById: req.user!.id,
      },
      include: { requestedBy: { select: { id: true, name: true, phone: true } }, reviewedBy: { select: { id: true, name: true, phone: true } } },
    });
    await prisma.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "APPROVAL_REQUESTED", entityType: "ApprovalRequest", entityId: approval.id, metadata: JSON.stringify({ actionType: data.actionType, entityId: data.entityId || null }) } });
    res.status(201).json({ approval: { ...approval, payload: parseJson(approval.payload) } });
  } catch (err) { next(err); }
});

const reviewSchema = z.object({ note: z.string().trim().max(500).optional() });

approvalsRouter.post("/:groupId/approvals/:approvalId/approve", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const approvalId = String(req.params.approvalId);
    const data = reviewSchema.parse(req.body || {});
    const approval = await (prisma as any).approvalRequest.findFirst({ where: { id: approvalId, groupId } });
    if (!approval) return res.status(404).json({ error: "Approval request not found" });
    if (approval.status !== "PENDING") return res.status(409).json({ error: `Request is already ${approval.status.toLowerCase()}` });
    if (approval.requestedById === req.user!.id) return res.status(403).json({ error: "Maker-checker: a different manager must approve this request" });

    const result = await prisma.$transaction(async (tx) => {
      const fresh = await (tx as any).approvalRequest.findFirst({ where: { id: approvalId, groupId } });
      if (!fresh || fresh.status !== "PENDING") throw new Error("Request is no longer pending");
      const execResult = await executeApproval(tx, fresh, req.user!.id);
      const updated = await (tx as any).approvalRequest.update({
        where: { id: approvalId },
        data: { status: "EXECUTED", reviewedById: req.user!.id, reviewNote: data.note?.trim() || null, executedAt: new Date() },
        include: { requestedBy: { select: { id: true, name: true, phone: true } }, reviewedBy: { select: { id: true, name: true, phone: true } } },
      });
      await tx.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "APPROVAL_APPROVED", entityType: "ApprovalRequest", entityId: approvalId, metadata: JSON.stringify({ actionType: fresh.actionType, entityId: fresh.entityId }) } });
      await tx.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "APPROVAL_EXECUTED", entityType: "ApprovalRequest", entityId: approvalId, metadata: JSON.stringify({ actionType: fresh.actionType, entityId: fresh.entityId }) } });
      return { approval: updated, result: execResult };
    });

    res.json({ ok: true, approval: { ...result.approval, payload: parseJson(result.approval.payload) }, result: result.result });
  } catch (err: any) {
    // if business execution failed, mark failed for audit (best-effort outside failed tx)
    try {
      const groupId = (req as any).groupId as string;
      const approvalId = String(req.params.approvalId);
      const existing = await (prisma as any).approvalRequest.findFirst({ where: { id: approvalId, groupId } });
      if (existing?.status === "PENDING") {
        await (prisma as any).approvalRequest.update({ where: { id: approvalId }, data: { status: "FAILED", reviewedById: req.user?.id, reviewNote: (err?.message || "Execution failed").slice(0, 500) } });
        await prisma.auditLog.create({ data: { groupId, actorId: req.user?.id, action: "APPROVAL_FAILED", entityType: "ApprovalRequest", entityId: approvalId, metadata: JSON.stringify({ error: err?.message || String(err) }) } });
      }
    } catch {}
    next(err);
  }
});

approvalsRouter.post("/:groupId/approvals/:approvalId/reject", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const approvalId = String(req.params.approvalId);
    const data = reviewSchema.parse(req.body || {});
    const approval = await (prisma as any).approvalRequest.findFirst({ where: { id: approvalId, groupId } });
    if (!approval) return res.status(404).json({ error: "Approval request not found" });
    if (approval.status !== "PENDING") return res.status(409).json({ error: `Request is already ${approval.status.toLowerCase()}` });
    if (approval.requestedById === req.user!.id) return res.status(403).json({ error: "Maker-checker: a different manager must review this request" });
    const updated = await (prisma as any).approvalRequest.update({
      where: { id: approvalId },
      data: { status: "REJECTED", reviewedById: req.user!.id, reviewNote: data.note?.trim() || null },
      include: { requestedBy: { select: { id: true, name: true, phone: true } }, reviewedBy: { select: { id: true, name: true, phone: true } } },
    });
    await prisma.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "APPROVAL_REJECTED", entityType: "ApprovalRequest", entityId: approvalId, metadata: JSON.stringify({ note: data.note || null }) } });
    res.json({ approval: { ...updated, payload: parseJson(updated.payload) } });
  } catch (err) { next(err); }
});

approvalsRouter.post("/:groupId/approvals/:approvalId/cancel", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const approvalId = String(req.params.approvalId);
    const approval = await (prisma as any).approvalRequest.findFirst({ where: { id: approvalId, groupId } });
    if (!approval) return res.status(404).json({ error: "Approval request not found" });
    if (approval.status !== "PENDING") return res.status(409).json({ error: `Request is already ${approval.status.toLowerCase()}` });
    if (approval.requestedById !== req.user!.id) return res.status(403).json({ error: "Only the requester can cancel this request" });
    const updated = await (prisma as any).approvalRequest.update({ where: { id: approvalId }, data: { status: "CANCELLED" }, include: { requestedBy: { select: { id: true, name: true, phone: true } }, reviewedBy: { select: { id: true, name: true, phone: true } } } });
    await prisma.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "APPROVAL_CANCELLED", entityType: "ApprovalRequest", entityId: approvalId, metadata: JSON.stringify({}) } });
    res.json({ approval: { ...updated, payload: parseJson(updated.payload) } });
  } catch (err) { next(err); }
});
