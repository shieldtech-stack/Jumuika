import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireGroupAccess, getMembership } from "../../middleware/auth.js";

export const reportsRouter = Router();

function currentPeriod(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

reportsRouter.get("/:groupId/reports/collections", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const period = (req.query.period as string) || currentPeriod();

    const obligations = await prisma.contributionObligation.findMany({
      where: { groupId, periodLabel: period },
      include: { plan: { include: { fund: true } } },
    });

    const byPlanMap = new Map<string, any>();
    for (const o of obligations) {
      const key = o.planId;
      const existing = byPlanMap.get(key) || {
        planId: o.planId,
        planName: o.plan.name,
        fundName: o.plan.fund?.name || null,
        due: 0,
        paid: 0,
        outstanding: 0,
        count: 0,
        paidCount: 0,
      };
      existing.due += o.amountDue;
      existing.paid += o.amountPaid;
      existing.outstanding += Math.max(0, o.amountDue - o.amountPaid);
      existing.count += 1;
      if (o.status === "PAID") existing.paidCount += 1;
      byPlanMap.set(key, existing);
    }

    const byPlan = Array.from(byPlanMap.values()).sort((a, b) => a.planName.localeCompare(b.planName));
    const totals = byPlan.reduce((t, r) => ({
      due: t.due + r.due,
      paid: t.paid + r.paid,
      outstanding: t.outstanding + r.outstanding,
      count: t.count + r.count,
      paidCount: t.paidCount + r.paidCount,
    }), { due: 0, paid: 0, outstanding: 0, count: 0, paidCount: 0 });

    res.json({ period, totals, byPlan });
  } catch (err) { next(err); }
});

reportsRouter.get("/:groupId/reports/member-statement", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const membership = getMembership(req);
    const requestedMemberId = (req.query.memberId as string) || membership.id;
    const roleName = (membership?.role?.name || "").toLowerCase();
    const isManager = ["admin","treasurer","chairperson","secretary","accountant"].includes(roleName);
    const memberId = isManager ? requestedMemberId : membership.id;

    const member = await prisma.groupMember.findFirst({
      where: { id: memberId, groupId },
      include: { user: { select: { id: true, name: true, phone: true } }, role: { select: { name: true } } },
    });
    if (!member) return res.status(404).json({ error: "Member not found" });

    const [obligations, contributions] = await Promise.all([
      prisma.contributionObligation.findMany({
        where: { groupId, memberId },
        include: { plan: { include: { fund: true } } },
        orderBy: [{ periodLabel: "desc" }, { plan: { name: "asc" } }],
      }),
      prisma.contribution.findMany({
        where: { groupId, memberId },
        include: { plan: { include: { fund: true } }, payment: true, journalEntry: { select: { entryNo: true } } },
        orderBy: { occurredAt: "desc" },
        take: 500,
      }),
    ]);

    const totals = {
      totalDue: obligations.reduce((s, o) => s + o.amountDue, 0),
      totalPaid: obligations.reduce((s, o) => s + o.amountPaid, 0),
      totalOutstanding: obligations.reduce((s, o) => s + Math.max(0, o.amountDue - o.amountPaid), 0),
      confirmedContributions: contributions.filter(c => c.status === "CONFIRMED").reduce((s, c) => s + c.amount, 0),
      reversedContributions: contributions.filter(c => c.status === "REVERSED").reduce((s, c) => s + c.amount, 0),
    };

    res.json({ member, totals, obligations, contributions });
  } catch (err) { next(err); }
});

reportsRouter.get("/:groupId/audit-logs", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const logs = await prisma.auditLog.findMany({
      where: { groupId },
      include: { actor: { select: { id: true, name: true, phone: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    res.json({ logs });
  } catch (err) { next(err); }
});
function toCsv(rows: Record<string, any>[]) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v: any) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(","), ...rows.map(r => headers.map(h => esc(r[h])).join(","))].join("\n");
}

reportsRouter.get("/:groupId/reports/collections/export", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const period = (req.query.period as string) || currentPeriod();
    const obligations = await prisma.contributionObligation.findMany({ where: { groupId, periodLabel: period }, include: { plan: { include: { fund: true } } } });
    const byPlanMap = new Map<string, any>();
    for (const o of obligations) {
      const key = o.planId;
      const existing = byPlanMap.get(key) || { planName: o.plan.name, fundName: o.plan.fund?.name || "", due: 0, paid: 0, outstanding: 0, count: 0, paidCount: 0 };
      existing.due += o.amountDue; existing.paid += o.amountPaid; existing.outstanding += Math.max(0, o.amountDue - o.amountPaid); existing.count += 1; if (o.status === "PAID") existing.paidCount += 1;
      byPlanMap.set(key, existing);
    }
    const rows = Array.from(byPlanMap.values()).map(r => ({ period, plan: r.planName, fund: r.fundName, due: r.due, paid: r.paid, outstanding: r.outstanding, paidCount: r.paidCount, count: r.count }));
    const csv = toCsv(rows.length ? rows : [{ period, plan: "", fund: "", due: 0, paid: 0, outstanding: 0, paidCount: 0, count: 0 }]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="collections-${period}.csv"`);
    res.send(csv);
  } catch (err) { next(err); }
});

reportsRouter.get("/:groupId/reports/member-statement/export", requireAuth, requireGroupAccess, async (req, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const membership = getMembership(req);
    const requestedMemberId = (req.query.memberId as string) || membership.id;
    const roleName = (membership?.role?.name || "").toLowerCase();
    const isManager = ["admin","treasurer","chairperson","secretary","accountant"].includes(roleName);
    const memberId = isManager ? requestedMemberId : membership.id;
    const member = await prisma.groupMember.findFirst({ where: { id: memberId, groupId }, include: { user: true } });
    if (!member) return res.status(404).json({ error: "Member not found" });
    const contributions = await prisma.contribution.findMany({ where: { groupId, memberId }, include: { plan: true, payment: true }, orderBy: { occurredAt: "desc" } });
    const rows = contributions.map(c => ({ date: c.occurredAt.toISOString(), member: member.user.name, memberNo: member.memberNo || "", plan: c.plan.name, amount: c.amount, channel: c.payment?.channel || c.source, reference: c.reference, status: c.status, notes: c.notes || "" }));
    const csv = toCsv(rows.length ? rows : [{ date: "", member: member.user.name, memberNo: member.memberNo || "", plan: "", amount: 0, channel: "", reference: "", status: "", notes: "" }]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="member-statement-${member.memberNo || member.id}.csv"`);
    res.send(csv);
  } catch (err) { next(err); }
});

