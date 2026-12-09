import { Request, Response, NextFunction } from "express";
import { prisma } from "../lib/prisma.js";

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i) | 0;
  return String(h >>> 0);
}

export async function idempotency(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
  const key = String(req.header("x-idempotency-key") || "").trim();
  if (!key) return next();
  const userId = (req as any).user?.id || null;
  const scope = `${method} ${req.baseUrl || ""}${req.path || ""}`;
  const bodyHash = hash(JSON.stringify(req.body || {}));
  const where: any = { scope, key, userId: userId ?? null };

  try {
    const existing = await (prisma as any).idempotencyKey.findFirst({ where });
    if (existing && existing.bodyHash !== bodyHash) {
      return res.status(409).json({ error: "Idempotency key reuse with different payload" });
    }
    if (existing && existing.statusCode != null && existing.responseBody != null) {
      res.setHeader("x-idempotent-replay", "true");
      return res.status(existing.statusCode).json(JSON.parse(existing.responseBody));
    }
  } catch {
    // If table not migrated yet, fail open rather than blocking writes.
    return next();
  }

  const originalJson = res.json.bind(res);
  (res as any).json = (payload: any) => {
    try {
      const statusCode = res.statusCode || 200;
      const responseBody = JSON.stringify(payload ?? null);
      const data = { scope, key, userId, method, path: req.originalUrl || req.path, bodyHash, statusCode, responseBody };
      // upsert by compound unique is not available due nullable userId; use find+create/update
      void (async () => {
        const found = await (prisma as any).idempotencyKey.findFirst({ where }).catch(() => null);
        if (found) await (prisma as any).idempotencyKey.update({ where: { id: found.id }, data: { statusCode, responseBody, bodyHash } }).catch(() => null);
        else await (prisma as any).idempotencyKey.create({ data }).catch(() => null);
      })();
    } catch {}
    return originalJson(payload);
  };
  next();
}
