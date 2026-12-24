import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import {
  CSRF_COOKIE_NAME,
  clearSessionCookie,
  generateCsrfToken,
  hashPassword,
  setCsrfCookie,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from "../lib/auth.js";
import { USERNAME_PATTERN, normalizeUsername } from "../lib/domain.js";
import { prisma } from "../lib/prisma.js";
import { serializeUser } from "../lib/serializers.js";
import { asyncHandler, parseBody, requireAuth, requireContractor } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please wait a few minutes and try again." },
});

const registerSchema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters.").max(72),
  full_name: z.string().trim().min(1).max(120),
  business_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).optional(),
});

const contractorLoginSchema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(72),
});

const workerLoginSchema = z.object({
  username: z.string().trim().transform(normalizeUsername).refine((v) => USERNAME_PATTERN.test(v), {
    message: "Invalid username format.",
  }),
  password: z.string().min(1).max(72),
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(72),
  new_password: z.string().min(8, "Password must be at least 8 characters.").max(72),
});

authRouter.get("/csrf", (req, res) => {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  const token = typeof existing === "string" && existing.length >= 32 ? existing : generateCsrfToken();
  setCsrfCookie(res, token);
  res.json({ csrfToken: token });
});

authRouter.get(
  "/session",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.currentUser!;
    const existingCsrf = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfToken =
      typeof existingCsrf === "string" && existingCsrf.length >= 32
        ? existingCsrf
        : generateCsrfToken();
    setCsrfCookie(res, csrfToken);
    res.json({ user: serializeUser(user), csrfToken });
  }),
);

authRouter.post(
  "/register",
  authLimiter,
  asyncHandler(async (req, res) => {
    const data = parseBody(registerSchema, req.body);
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new AppError(409, "An account with that email already exists.", "EMAIL_TAKEN");
    }
    const passwordHash = await hashPassword(data.password);
    const user = await prisma.user.create({
      data: {
        role: "CONTRACTOR",
        email: data.email,
        passwordHash,
        fullName: data.full_name,
        businessName: data.business_name,
        phone: data.phone || null,
      },
    });
    const token = signSessionToken({ sub: user.id, role: user.role });
    const csrfToken = generateCsrfToken();
    setSessionCookie(res, token);
    setCsrfCookie(res, csrfToken);
    res.status(201).json({ user: serializeUser(user), csrfToken });
  }),
);

authRouter.post(
  "/contractor/login",
  authLimiter,
  asyncHandler(async (req, res) => {
    const data = parseBody(contractorLoginSchema, req.body);
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (!user || !(await verifyPassword(data.password, user.passwordHash))) {
      throw new AppError(401, "Wrong email or password.", "INVALID_CREDENTIALS");
    }
    if (user.role !== "CONTRACTOR") {
      throw new AppError(403, "This is a worker account. Please use Worker login.", "WRONG_PORTAL");
    }
    const token = signSessionToken({ sub: user.id, role: user.role });
    const csrfToken = generateCsrfToken();
    setSessionCookie(res, token);
    setCsrfCookie(res, csrfToken);
    res.json({ user: serializeUser(user), csrfToken });
  }),
);

authRouter.post(
  "/worker/login",
  authLimiter,
  asyncHandler(async (req, res) => {
    const data = parseBody(workerLoginSchema, req.body);
    const user = await prisma.user.findUnique({ where: { username: data.username } });
    if (!user || !(await verifyPassword(data.password, user.passwordHash))) {
      throw new AppError(401, "Wrong username or password.", "INVALID_CREDENTIALS");
    }
    if (user.role !== "WORKER") {
      throw new AppError(403, "This is not a worker account. Please use Contractor login.", "WRONG_PORTAL");
    }
    const token = signSessionToken({ sub: user.id, role: user.role });
    const csrfToken = generateCsrfToken();
    setSessionCookie(res, token);
    setCsrfCookie(res, csrfToken);
    res.json({ user: serializeUser(user), csrfToken });
  }),
);

authRouter.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.post(
  "/change-password",
  authLimiter,
  requireAuth,
  requireContractor,
  asyncHandler(async (req, res) => {
    const data = parseBody(changePasswordSchema, req.body);
    const user = req.currentUser!;
    if (!(await verifyPassword(data.current_password, user.passwordHash))) {
      throw new AppError(400, "Current password is incorrect.", "INVALID_PASSWORD");
    }
    const passwordHash = await hashPassword(data.new_password);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    res.json({ ok: true });
  }),
);
