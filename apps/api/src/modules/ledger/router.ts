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
