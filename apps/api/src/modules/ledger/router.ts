import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireGroupAccess } from "../../middleware/auth.js";

export const ledgerRouter = Router();

ledgerRouter.get("/:groupId/journal-entries", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const entries = await prisma.journalEntry.findMany({
      where: { groupId },
      include: {
        lines: { include: { account: true, fund: true } },
        postedBy: { select: { id: true, name: true } },
        contribution: { select: { id: true, reference: true } },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 200,
    });
    res.json({ entries });
  } catch (err) { next(err); }
});

function toCsv(rows: Record<string, any>[]) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v: any) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}

async function buildTrialBalance(groupId: string) {
  const accounts = await prisma.financialAccount.findMany({
    where: { groupId, isActive: true },
    include: { lines: { select: { debit: true, credit: true } }, fund: true },
    orderBy: { code: "asc" },
  });
  const rows = accounts.map((a) => {
    const debit = a.lines.reduce((s, l) => s + l.debit, 0);
    const credit = a.lines.reduce((s, l) => s + l.credit, 0);
    const balance = a.normalSide === "DEBIT" ? debit - credit : credit - debit;
    return { accountId: a.id, code: a.code, name: a.name, type: a.type, normalSide: a.normalSide, fund: a.fund?.name || null, debit, credit, balance };
  });
  const totals = rows.reduce((t, r) => ({ debit: t.debit + r.debit, credit: t.credit + r.credit }), { debit: 0, credit: 0 });
  return { rows, totals, balanced: totals.debit === totals.credit };
}

ledgerRouter.get("/:groupId/trial-balance", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    res.json(await buildTrialBalance(groupId));
  } catch (err) { next(err); }
});

ledgerRouter.get("/:groupId/trial-balance/export", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const tb = await buildTrialBalance(groupId);
    const rows = tb.rows.map((r) => ({ code: r.code, account: r.name, type: r.type, normalSide: r.normalSide, fund: r.fund || "", debit: r.debit, credit: r.credit, balance: r.balance }));
    rows.push({ code: "", account: "TOTALS", type: "", normalSide: "", fund: "", debit: tb.totals.debit, credit: tb.totals.credit, balance: tb.totals.debit - tb.totals.credit } as any);
    const csv = toCsv(rows.length ? rows : [{ code: "", account: "", type: "", normalSide: "", fund: "", debit: 0, credit: 0, balance: 0 }]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="trial-balance-${groupId}.csv"`);
    res.send(csv);
  } catch (err) { next(err); }
});


ledgerRouter.post("/:groupId/journal-entries/:entryId/reverse", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const { canManage } = await import("../../middleware/auth.js");
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const entryId = String(req.params.entryId);
    const reason = String((req.body as any)?.reason || "").trim();
    if (reason.length < 3) return res.status(400).json({ error: "Reason (min 3 chars) is required" });

    const entry = await prisma.journalEntry.findFirst({ where: { id: entryId, groupId }, include: { contribution: { select: { id: true, reference: true } } } });
    if (!entry) return res.status(404).json({ error: "Journal entry not found" });
    if (entry.status === "REVERSED") return res.status(409).json({ error: "Journal entry already reversed" });
    if (entry.reversalOfId) return res.status(409).json({ error: "Cannot reverse a reversal entry" });
    const existing = await prisma.journalEntry.findUnique({ where: { reversalOfId: entry.id } });
    if (existing) return res.status(409).json({ error: "Journal entry already reversed" });

    const existingPending = await (prisma as any).approvalRequest.findFirst({ where: { groupId, actionType: "JOURNAL_REVERSAL", entityId: entryId, status: "PENDING" } });
    if (existingPending) return res.status(409).json({ error: "A pending reversal approval request already exists for this entry", approvalId: existingPending.id });

    const approval = await (prisma as any).approvalRequest.create({
      data: {
        groupId,
        actionType: "JOURNAL_REVERSAL",
        entityType: "JournalEntry",
        entityId: entryId,
        payload: JSON.stringify({ reason, entryNo: entry.entryNo, contributionReference: entry.contribution?.reference || null }),
        reason,
        status: "PENDING",
        requestedById: (req as any).user!.id,
      },
    });
    await prisma.auditLog.create({ data: { groupId, actorId: (req as any).user!.id, action: "APPROVAL_REQUESTED", entityType: "ApprovalRequest", entityId: approval.id, metadata: JSON.stringify({ actionType: "JOURNAL_REVERSAL", entryId, entryNo: entry.entryNo, reason }) } });
    res.status(202).json({ ok: true, approvalRequired: true, message: "Journal reversal submitted for maker-checker approval.", approval });
  } catch (err) { next(err); }
});