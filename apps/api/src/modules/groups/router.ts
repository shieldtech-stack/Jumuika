import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireGroupAccess, AuthedRequest, canManage, getMembership } from "../../middleware/auth.js";

export const groupsRouter = Router();

const createGroupSchema = z.object({
  name: z.string().min(2),
  location: z.string().optional(),
  registrationType: z.string().optional(),
  paybill: z.string().optional(),
  accountPrefix: z.string().optional(),
});

async function bootstrapGroup(groupId: string, creatorUserId: string, creatorMemberNo: string) {
  // Roles
  const [adminRole, treasurerRole, secretaryRole, memberRole] = await Promise.all([
    prisma.role.create({ data: { groupId, name: "Admin", isSystem: true, permissions: JSON.stringify(["*"]) } }),
    prisma.role.create({ data: { groupId, name: "Treasurer", isSystem: true, permissions: JSON.stringify(["finance.*", "members.read", "reports.read", "approvals.*"]) } }),
    prisma.role.create({ data: { groupId, name: "Secretary", isSystem: true, permissions: JSON.stringify(["members.*", "meetings.*", "reports.read"]) } }),
    prisma.role.create({ data: { groupId, name: "Member", isSystem: true, permissions: JSON.stringify(["self.read", "self.pay"]) } }),
  ]);

  // Funds
  const [generalFund, savingsFund, welfareFund] = await Promise.all([
    prisma.financialFund.create({ data: { groupId, name: "General Fund", type: "GENERAL" } }),
    prisma.financialFund.create({ data: { groupId, name: "Savings Fund", type: "SAVINGS" } }),
    prisma.financialFund.create({ data: { groupId, name: "Welfare Fund", type: "WELFARE" } }),
  ]);

  // Chart of accounts (minimal but real double-entry)
  await prisma.financialAccount.createMany({
    data: [
      { groupId, code: "1000", name: "Cash / Bank / M-Pesa", type: "ASSET", normalSide: "DEBIT", isSystem: true },
      { groupId, code: "1100", name: "Loans Receivable", type: "ASSET", normalSide: "DEBIT", isSystem: true, fundId: generalFund.id },
      { groupId, code: "2000", name: "Members Savings Liability", type: "LIABILITY", normalSide: "CREDIT", isSystem: true, fundId: savingsFund.id },
      { groupId, code: "2100", name: "Welfare Fund Balance", type: "LIABILITY", normalSide: "CREDIT", isSystem: true, fundId: welfareFund.id },
      { groupId, code: "2200", name: "General Fund Balance", type: "LIABILITY", normalSide: "CREDIT", isSystem: true, fundId: generalFund.id },
      { groupId, code: "3000", name: "Accumulated Surplus", type: "EQUITY", normalSide: "CREDIT", isSystem: true },
      { groupId, code: "4000", name: "Contributions Income", type: "INCOME", normalSide: "CREDIT", isSystem: true },
      { groupId, code: "4100", name: "Penalties & Fees Income", type: "INCOME", normalSide: "CREDIT", isSystem: true },
      { groupId, code: "5000", name: "Welfare Expenses / Payouts", type: "EXPENSE", normalSide: "DEBIT", isSystem: true, fundId: welfareFund.id },
      { groupId, code: "5100", name: "Operating Expenses", type: "EXPENSE", normalSide: "DEBIT", isSystem: true, fundId: generalFund.id },
    ],
  });

  // Activities (configurable modules)
  await prisma.groupActivity.createMany({
    data: [
      { groupId, key: "SAVINGS", name: "Savings", isEnabled: true },
      { groupId, key: "LOANS", name: "Table Banking / Loans", isEnabled: false },
      { groupId, key: "MERRY_GO_ROUND", name: "Merry-Go-Round", isEnabled: false },
      { groupId, key: "WELFARE", name: "Welfare / Funeral", isEnabled: true },
      { groupId, key: "DEVELOPMENT", name: "Development Projects", isEnabled: false },
    ],
  });

  // Creator membership as Admin
  await prisma.groupMember.create({
    data: { groupId, userId: creatorUserId, roleId: adminRole.id, memberNo: creatorMemberNo, status: "ACTIVE" },
  });

  return { adminRole, treasurerRole, secretaryRole, memberRole, generalFund, savingsFund, welfareFund };
}

groupsRouter.post("/", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const data = createGroupSchema.parse(req.body);
    const prefix = (data.accountPrefix || data.name.slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "GRP";
    const group = await prisma.group.create({
      data: {
        name: data.name.trim(),
        location: data.location?.trim() || null,
        registrationType: data.registrationType?.trim() || null,
        paybill: data.paybill?.trim() || null,
        accountPrefix: prefix,
      },
    });
    await bootstrapGroup(group.id, req.user!.id, `${prefix}-001`);
    await prisma.auditLog.create({
      data: { groupId: group.id, actorId: req.user!.id, action: "GROUP_CREATED", entityType: "Group", entityId: group.id, metadata: JSON.stringify({ name: group.name }) },
    });
    const full = await prisma.group.findUnique({
      where: { id: group.id },
      include: { activities: true, funds: true, _count: { select: { members: true } } },
    });
    res.status(201).json({ group: full });
  } catch (err) { next(err); }
});

groupsRouter.get("/:groupId", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      include: {
        activities: { orderBy: { key: "asc" } },
        funds: { orderBy: { name: "asc" } },
        _count: { select: { members: true } },
      },
    });
    if (!group) return res.status(404).json({ error: "Group not found" });
    res.json({ group, membership: getMembership(req) });
  } catch (err) { next(err); }
});

groupsRouter.get("/:groupId/members", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const members = await prisma.groupMember.findMany({
      where: { groupId },
      include: { user: { select: { id: true, name: true, phone: true, email: true } }, role: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    });
    res.json({ members });
  } catch (err) { next(err); }
});

const addMemberSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(9),
  email: z.string().email().optional().or(z.literal("")),
  roleId: z.string().optional(),
  memberNo: z.string().optional(),
  nationalId: z.string().optional(),
  nextOfKinName: z.string().optional(),
  nextOfKinPhone: z.string().optional(),
  beneficiaryName: z.string().optional(),
  beneficiaryPhone: z.string().optional(),
  beneficiaryRelation: z.string().optional(),
  notes: z.string().optional(),
});

groupsRouter.post("/:groupId/members", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const data = addMemberSchema.parse(req.body);
    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group) return res.status(404).json({ error: "Group not found" });

    let user = await prisma.user.findUnique({ where: { phone: data.phone.trim() } });
    if (!user) {
      const tempPassword = Math.random().toString(36).slice(2, 10);
      user = await prisma.user.create({
        data: {
          name: data.name.trim(),
          phone: data.phone.trim(),
          email: data.email || null,
          passwordHash: await bcrypt.hash(tempPassword, 10),
        },
      });
      // NOTE: in production send invite/SMS with reset link. For MVP we return a note.
      (res as any).locals = { tempPassword };
    }

    const existing = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: user.id } } });
    if (existing) return res.status(409).json({ error: "User is already a member of this group" });

    let roleId = data.roleId || null;
    if (!roleId) {
      const memberRole = await prisma.role.findFirst({ where: { groupId, name: "Member" } });
      roleId = memberRole?.id || null;
    }

    const count = await prisma.groupMember.count({ where: { groupId } });
    const memberNo = data.memberNo?.trim() || `${group.accountPrefix || "MB"}-${String(count + 1).padStart(3, "0")}`;

    const member = await prisma.groupMember.create({
      data: {
        groupId,
        userId: user.id,
        roleId,
        memberNo,
        nationalId: data.nationalId?.trim() || null,
        nextOfKinName: data.nextOfKinName?.trim() || null,
        nextOfKinPhone: data.nextOfKinPhone?.trim() || null,
        beneficiaryName: data.beneficiaryName?.trim() || null,
        beneficiaryPhone: data.beneficiaryPhone?.trim() || null,
        beneficiaryRelation: data.beneficiaryRelation?.trim() || null,
        notes: data.notes?.trim() || null,
        status: "ACTIVE",
      },
      include: { user: { select: { id: true, name: true, phone: true, email: true } }, role: { select: { id: true, name: true } } },
    });

    await prisma.auditLog.create({
      data: { groupId, actorId: req.user!.id, action: "MEMBER_ADDED", entityType: "GroupMember", entityId: member.id, metadata: JSON.stringify({ userId: user.id, phone: user.phone, memberNo: member.memberNo }) },
    });

    const tempPassword = (res as any).locals?.tempPassword;
    res.status(201).json({ member, ...(tempPassword ? { tempPasswordNote: "New user created. Share a password reset/invite flow in production.", tempPassword } : {}) });
  } catch (err) { next(err); }
});
const updateMemberSchema = z.object({
  roleId: z.string().optional().nullable(),
  status: z.enum(["ACTIVE", "SUSPENDED", "EXITED"]).optional(),
  memberNo: z.string().optional(),
  nationalId: z.string().optional().nullable(),
  nextOfKinName: z.string().optional().nullable(),
  nextOfKinPhone: z.string().optional().nullable(),
  beneficiaryName: z.string().optional().nullable(),
  beneficiaryPhone: z.string().optional().nullable(),
  beneficiaryRelation: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  reason: z.string().trim().min(3).max(300).optional(),
});

groupsRouter.patch("/:groupId/members/:memberId", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const memberId = String(req.params.memberId);
    const data = updateMemberSchema.parse(req.body);
    const existing = await prisma.groupMember.findFirst({
      where: { id: memberId, groupId },
      include: { role: { select: { name: true } }, user: { select: { id: true, name: true } } },
    });
    if (!existing) return res.status(404).json({ error: "Member not found" });

    // Maker-checker: sensitive changes (status/role) must go through approvals.
    if (data.status !== undefined && data.status !== existing.status) {
      return res.status(400).json({ error: "Member status changes require maker-checker approval. Use the Approvals flow." });
    }
    if (data.roleId !== undefined) {
      const nextRoleId = data.roleId || null;
      if (nextRoleId !== (existing.roleId || null)) {
        return res.status(400).json({ error: "Member role changes require maker-checker approval. Use the Approvals flow." });
      }
    }

    const member = await prisma.groupMember.update({
      where: { id: memberId },
      data: {
        ...(data.memberNo !== undefined ? { memberNo: data.memberNo.trim() || null } : {}),
        ...(data.nationalId !== undefined ? { nationalId: data.nationalId?.trim() || null } : {}),
        ...(data.nextOfKinName !== undefined ? { nextOfKinName: data.nextOfKinName?.trim() || null } : {}),
        ...(data.nextOfKinPhone !== undefined ? { nextOfKinPhone: data.nextOfKinPhone?.trim() || null } : {}),
        ...(data.beneficiaryName !== undefined ? { beneficiaryName: data.beneficiaryName?.trim() || null } : {}),
        ...(data.beneficiaryPhone !== undefined ? { beneficiaryPhone: data.beneficiaryPhone?.trim() || null } : {}),
        ...(data.beneficiaryRelation !== undefined ? { beneficiaryRelation: data.beneficiaryRelation?.trim() || null } : {}),
        ...(data.notes !== undefined ? { notes: data.notes?.trim() || null } : {}),
      },
      include: { user: { select: { id: true, name: true, phone: true, email: true } }, role: { select: { id: true, name: true } } },
    });

    await prisma.auditLog.create({
      data: { groupId, actorId: req.user!.id, action: "MEMBER_UPDATED", entityType: "GroupMember", entityId: member.id, metadata: JSON.stringify({ memberNo: data.memberNo, nationalId: data.nationalId, nextOfKinName: data.nextOfKinName, nextOfKinPhone: data.nextOfKinPhone, beneficiaryName: data.beneficiaryName, beneficiaryPhone: data.beneficiaryPhone, beneficiaryRelation: data.beneficiaryRelation, notes: data.notes }) },
    });
    res.json({ member });
  } catch (err) { next(err); }
});

groupsRouter.get("/:groupId/funds", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const funds = await prisma.financialFund.findMany({ where: { groupId }, orderBy: { name: "asc" } });
    res.json({ funds });
  } catch (err) { next(err); }
});

groupsRouter.get("/:groupId/accounts", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const accounts = await prisma.financialAccount.findMany({ where: { groupId }, include: { fund: true }, orderBy: { code: "asc" } });
    res.json({ accounts });
  } catch (err) { next(err); }
});

groupsRouter.get("/:groupId/roles", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = (req as any).groupId as string;
    const roles = await prisma.role.findMany({ where: { groupId }, orderBy: { name: "asc" } });
    res.json({ roles });
  } catch (err) { next(err); }
});

const updateGroupSchema = z.object({
  name: z.string().min(2).optional(),
  location: z.string().optional().nullable(),
  registrationType: z.string().optional().nullable(),
  paybill: z.string().optional().nullable(),
  accountPrefix: z.string().optional().nullable(),
  booksClosedThrough: z.string().optional().nullable(), // ISO date (YYYY-MM-DD) or null to reopen
});

groupsRouter.patch("/:groupId", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const data = updateGroupSchema.parse(req.body);

    if (data.booksClosedThrough !== undefined) {
      return res.status(400).json({ error: "Books close/reopen requires maker-checker approval. Use the Approvals flow." });
    }

    const group = await prisma.group.update({
      where: { id: groupId },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.location !== undefined ? { location: data.location?.trim() || null } : {}),
        ...(data.registrationType !== undefined ? { registrationType: data.registrationType?.trim() || null } : {}),
        ...(data.paybill !== undefined ? { paybill: data.paybill?.trim() || null } : {}),
        ...(data.accountPrefix !== undefined ? { accountPrefix: data.accountPrefix?.trim() || null } : {}),
      },
    });
    await prisma.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "GROUP_UPDATED", entityType: "Group", entityId: groupId, metadata: JSON.stringify({ ...data }) } });
    res.json({ group });
  } catch (err) { next(err); }
});

groupsRouter.patch("/:groupId/activities/:key", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const key = String(req.params.key).toUpperCase();
    const isEnabled = Boolean(req.body?.isEnabled);
    const activity = await prisma.groupActivity.findFirst({ where: { groupId, key } });
    if (!activity) return res.status(404).json({ error: "Activity not found" });
    const updated = await prisma.groupActivity.update({ where: { id: activity.id }, data: { isEnabled } });
    await prisma.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "ACTIVITY_TOGGLED", entityType: "GroupActivity", entityId: activity.id, metadata: JSON.stringify({ key, isEnabled }) } });
    res.json({ activity: updated });
  } catch (err) { next(err); }
});

const createFundSchema = z.object({
  name: z.string().min(2),
  type: z.enum(["SAVINGS", "LOANS", "WELFARE", "DEVELOPMENT", "GENERAL"]).default("GENERAL"),
});

groupsRouter.post("/:groupId/funds", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const data = createFundSchema.parse(req.body);
    const existing = await prisma.financialFund.findFirst({ where: { groupId, name: data.name.trim() } });
    if (existing) return res.status(409).json({ error: "Fund name already exists" });
    const fund = await prisma.financialFund.create({ data: { groupId, name: data.name.trim(), type: data.type } });

    // Create a matching liability account for the fund so postings can be tracked by fund (simple MVP mapping)
    const codeBase = data.type === "SAVINGS" ? "20" : data.type === "WELFARE" ? "21" : data.type === "LOANS" ? "22" : data.type === "DEVELOPMENT" ? "23" : "24";
    // find next available code
    const existingCodes = await prisma.financialAccount.findMany({ where: { groupId, code: { startsWith: codeBase } }, select: { code: true } });
    let suffix = 90;
    const used = new Set(existingCodes.map(a => a.code));
    while (used.has(`${codeBase}${suffix}`)) suffix++;
    const code = `${codeBase}${suffix}`;
    await prisma.financialAccount.create({
      data: { groupId, fundId: fund.id, code, name: `${data.name.trim()} Balance`, type: "LIABILITY", normalSide: "CREDIT", isSystem: false },
    });

    await prisma.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "FUND_CREATED", entityType: "FinancialFund", entityId: fund.id, metadata: JSON.stringify({ name: fund.name, type: fund.type }) } });
    res.status(201).json({ fund });
  } catch (err) { next(err); }
});





const exitSettlementSchema = z.object({
  amount: z.number().int().min(0),
  note: z.string().trim().max(500).optional(),
});

groupsRouter.post("/:groupId/members/:memberId/exit-settlement", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const memberId = String(req.params.memberId);
    const data = exitSettlementSchema.parse(req.body);
    const existing = await prisma.groupMember.findFirst({ where: { id: memberId, groupId }, include: { user: { select: { name: true } } } });
    if (!existing) return res.status(404).json({ error: "Member not found" });
    if (existing.status !== "EXITED") return res.status(400).json({ error: "Exit settlement can only be recorded for EXITED members" });
    const member = await prisma.groupMember.update({
      where: { id: memberId },
      data: { exitSettledAt: new Date(), exitSettlementAmount: data.amount },
      include: { user: { select: { id: true, name: true, phone: true, email: true } }, role: { select: { id: true, name: true } } },
    });
    await prisma.auditLog.create({
      data: { groupId, actorId: req.user!.id, action: "MEMBER_EXIT_SETTLED", entityType: "GroupMember", entityId: memberId, metadata: JSON.stringify({ amount: data.amount, note: data.note || null, memberName: existing.user?.name || null }) },
    });
    res.json({ member });
  } catch (err) { next(err); }
});


const inviteSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(9),
  email: z.string().email().optional().or(z.literal("")),
  roleId: z.string().optional(),
  memberNo: z.string().optional(),
  nationalId: z.string().optional(),
  nextOfKinName: z.string().optional(),
  nextOfKinPhone: z.string().optional(),
  beneficiaryName: z.string().optional(),
  beneficiaryPhone: z.string().optional(),
  beneficiaryRelation: z.string().optional(),
});

groupsRouter.post("/:groupId/invites", requireAuth, requireGroupAccess, async (req: AuthedRequest, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: "Insufficient permissions" });
    const groupId = (req as any).groupId as string;
    const data = inviteSchema.parse(req.body);
    const phone = data.phone.trim();
    const email = data.email?.trim() || null;

    let user = await prisma.user.findUnique({ where: { phone } });
    let tempPassword: string | null = null;
    if (!user) {
      tempPassword = Math.random().toString(36).slice(2, 10) + "A1";
      const passwordHash = await bcrypt.hash(tempPassword, 10);
      user = await prisma.user.create({ data: { name: data.name.trim(), phone, email, passwordHash } });
    } else {
      user = await prisma.user.update({ where: { id: user.id }, data: { name: user.name || data.name.trim(), email: user.email || email } });
    }

    const existingMember = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: user.id } } });
    if (existingMember && existingMember.status !== "INVITED") return res.status(409).json({ error: "User is already a member of this group" });

    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group) return res.status(404).json({ error: "Group not found" });
    let roleId = data.roleId || null;
    if (!roleId) { const memberRole = await prisma.role.findFirst({ where: { groupId, name: "Member" } }); roleId = memberRole?.id || null; }
    const count = await prisma.groupMember.count({ where: { groupId } });
    const memberNo = data.memberNo?.trim() || `${group.accountPrefix || "MB"}-${String(count + 1).padStart(3, "0")}`;

    const member = existingMember
      ? await prisma.groupMember.update({ where: { id: existingMember.id }, data: { roleId, memberNo, status: "INVITED", statusReason: "Invited - pending acceptance", statusChangedAt: new Date(), statusChangedById: req.user!.id, nationalId: data.nationalId?.trim() || null, nextOfKinName: data.nextOfKinName?.trim() || null, nextOfKinPhone: data.nextOfKinPhone?.trim() || null, beneficiaryName: data.beneficiaryName?.trim() || null, beneficiaryPhone: data.beneficiaryPhone?.trim() || null, beneficiaryRelation: data.beneficiaryRelation?.trim() || null }, include: { user: { select: { id:true, name:true, phone:true, email:true } }, role: { select: { id:true, name:true } } } })
      : await prisma.groupMember.create({ data: { groupId, userId: user.id, roleId, memberNo, status: "INVITED", statusReason: "Invited - pending acceptance", statusChangedAt: new Date(), statusChangedById: req.user!.id, nationalId: data.nationalId?.trim() || null, nextOfKinName: data.nextOfKinName?.trim() || null, nextOfKinPhone: data.nextOfKinPhone?.trim() || null, beneficiaryName: data.beneficiaryName?.trim() || null, beneficiaryPhone: data.beneficiaryPhone?.trim() || null, beneficiaryRelation: data.beneficiaryRelation?.trim() || null }, include: { user: { select: { id:true, name:true, phone:true, email:true } }, role: { select: { id:true, name:true } } } });

    await prisma.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "MEMBER_INVITED", entityType: "GroupMember", entityId: member.id, metadata: JSON.stringify({ userId: user.id, phone, memberNo }) } });
    res.status(201).json({ member, tempPassword, note: "Share login details with the member. In production this would be sent via SMS/WhatsApp." });
  } catch (err) { next(err); }
});

groupsRouter.post("/:groupId/invites/accept", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const groupId = String(req.params.groupId);
    const membership = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: req.user!.id } } });
    if (!membership) return res.status(404).json({ error: "Membership not found" });
    if (membership.status !== "INVITED") return res.status(409).json({ error: "No pending invite for this account" });
    const updated = await prisma.groupMember.update({ where: { id: membership.id }, data: { status: "ACTIVE", statusReason: "Invite accepted", statusChangedAt: new Date(), statusChangedById: req.user!.id }, include: { user: { select: { id:true, name:true, phone:true, email:true } }, role: { select: { id:true, name:true } } } });
    await prisma.auditLog.create({ data: { groupId, actorId: req.user!.id, action: "MEMBER_INVITE_ACCEPTED", entityType: "GroupMember", entityId: membership.id, metadata: JSON.stringify({}) } });
    res.json({ member: updated });
  } catch (err) { next(err); }
});
