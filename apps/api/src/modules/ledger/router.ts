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

ledgerRouter.get("/:groupId/trial-balance", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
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
    res.json({ rows, totals, balanced: totals.debit === totals.credit });
  } catch (err) { next(err); }
});
