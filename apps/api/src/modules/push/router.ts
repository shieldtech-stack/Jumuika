import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, AuthedRequest } from "../../middleware/auth.js";

export const pushRouter = Router();

const subSchema = z.object({
  groupId: z.string().optional(),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
  }),
  userAgent: z.string().optional(),
});

pushRouter.get("/vapid-public-key", (_req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || null, enabled: !!process.env.VAPID_PUBLIC_KEY });
});

pushRouter.post("/subscribe", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = subSchema.parse(req.body);
    const row = await (prisma as any).pushSubscription.upsert({
      where: { endpoint: body.subscription.endpoint },
      update: { groupId: body.groupId || null, userId: req.user!.id, p256dh: body.subscription.keys.p256dh, auth: body.subscription.keys.auth, userAgent: body.userAgent || null },
      create: { groupId: body.groupId || null, userId: req.user!.id, endpoint: body.subscription.endpoint, p256dh: body.subscription.keys.p256dh, auth: body.subscription.keys.auth, userAgent: body.userAgent || null },
    });
    res.status(201).json({ ok: true, subscription: { id: row.id } });
  } catch (err) { next(err); }
});

const unsubSchema = z.object({ endpoint: z.string().url() });
pushRouter.post("/unsubscribe", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = unsubSchema.parse(req.body);
    await (prisma as any).pushSubscription.deleteMany({ where: { endpoint: body.endpoint, userId: req.user!.id } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
