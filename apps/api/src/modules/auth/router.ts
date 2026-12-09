import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { signToken } from "../../lib/auth.js";
import { requireAuth, AuthedRequest } from "../../middleware/auth.js";

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(9),
  email: z.string().email().optional().or(z.literal("")),
  password: z.string().min(6),
});

authRouter.post("/register", async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { phone: data.phone } });
    if (existing) return res.status(409).json({ error: "Phone number already registered" });
    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: {
        name: data.name.trim(),
        phone: data.phone.trim(),
        email: data.email || null,
        passwordHash,
      },
      select: { id: true, name: true, phone: true, email: true, createdAt: true },
    });
    const token = signToken({ userId: user.id, phone: user.phone, name: user.name });
    res.status(201).json({ token, user });
  } catch (err) { next(err); }
});

const loginSchema = z.object({
  phone: z.string().min(9),
  password: z.string().min(1),
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { phone: data.phone.trim() } });
    if (!user || !user.isActive) return res.status(401).json({ error: "Invalid phone number or password" });
    const ok = await bcrypt.compare(data.password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid phone number or password" });
    const token = signToken({ userId: user.id, phone: user.phone, name: user.name });
    res.json({
      token,
      user: { id: user.id, name: user.name, phone: user.phone, email: user.email },
    });
  } catch (err) { next(err); }
});

authRouter.get("/me", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true, name: true, phone: true, email: true,
        memberships: {
          where: { status: { in: ["ACTIVE", "INVITED"] } },
          include: { group: { select: { id: true, name: true, location: true, currency: true } }, role: { select: { id: true, name: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ user });
  } catch (err) { next(err); }
});

