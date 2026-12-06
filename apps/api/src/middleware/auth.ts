import { NextFunction, Request, Response } from "express";
import { verifyToken } from "../lib/auth.js";
import { prisma } from "../lib/prisma.js";

export type AuthedRequest = Request & {
  user?: { id: string; phone: string; name: string };
};

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing authorization token" });
  }
  try {
    const payload = verifyToken(header.slice(7));
    req.user = { id: payload.userId, phone: payload.phone, name: payload.name };
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

export async function requireGroupAccess(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  const groupId = (req.params.groupId || req.body?.groupId || req.query.groupId) as string | undefined;
  if (!groupId) return res.status(400).json({ error: "groupId is required" });
  if (!req.user) return res.status(401).json({ error: "Unauthorized" });

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: req.user.id } },
    include: { role: true },
  });
  if (!membership || membership.status !== "ACTIVE") {
    return res.status(403).json({ error: "No access to this group" });
  }
  (req as any).membership = membership;
  (req as any).groupId = groupId;
  next();
}

export function getMembership(req: Request) {
  return (req as any).membership as { id: string; groupId: string; userId: string; roleId: string | null; role?: { name: string; permissions: string } | null };
}

export function canManage(req: Request): boolean {
  const m = getMembership(req);
  const roleName = m?.role?.name?.toLowerCase() || "";
  // Simple MVP RBAC: treasurer/admin/secretary/chairperson can manage; members can view + record own? 
  // For manual recording we allow managers. Adjust as roles evolve.
  return ["treasurer", "admin", "chairperson", "secretary", "accountant"].includes(roleName);
}
