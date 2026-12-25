import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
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
import { isSmtpConfigured, sendPasswordResetOtpEmail } from "../lib/mailer.js";
import {
  OTP_MAX_ATTEMPTS,
  OTP_PATTERN,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_MINUTES,
  OTP_TTL_SECONDS,
  computeOtpExpiry,
  generateNumericOtp,
  getResendWaitSeconds,
  hashOtp,
  isOtpExpired,
  verifyOtpHash,
} from "../lib/otp.js";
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

const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "Too many OTP requests. Please wait a few minutes and try again.",
    code: "OTP_RATE_LIMITED",
  },
});

const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "Too many OTP verification attempts. Please wait a few minutes and try again.",
    code: "OTP_RATE_LIMITED",
  },
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(254).transform((v) => v.toLowerCase()),
});

const verifyResetOtpSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(254).transform((v) => v.toLowerCase()),
  otp: z.string().trim().regex(OTP_PATTERN, "Enter the 6-digit OTP sent to your email."),
});

const resetPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(254).transform((v) => v.toLowerCase()),
  otp: z.string().trim().regex(OTP_PATTERN, "Enter the 6-digit OTP sent to your email."),
  new_password: z.string().min(8, "Password must be at least 8 characters.").max(72),
});

const GENERIC_OTP_SENT_MESSAGE =
  "If a contractor account exists for that email, a 6-digit OTP has been sent. It is valid for 3 minutes.";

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

authRouter.post(
  "/forgot-password",
  otpRequestLimiter,
  asyncHandler(async (req, res) => {
    const data = parseBody(forgotPasswordSchema, req.body);
    if (!isSmtpConfigured()) {
      throw new AppError(
        503,
        "Password reset email is not configured on the server yet.",
        "EMAIL_NOT_CONFIGURED",
      );
    }

    const user = await prisma.user.findUnique({ where: { email: data.email } });
    // Avoid disclosing whether an email is registered as a contractor account.
    if (!user || user.role !== "CONTRACTOR") {
      res.json({
        ok: true,
        message: GENERIC_OTP_SENT_MESSAGE,
        expires_in_seconds: OTP_TTL_SECONDS,
        resend_after_seconds: OTP_RESEND_COOLDOWN_SECONDS,
      });
      return;
    }

    const now = new Date();
    const latestOtp = await prisma.passwordResetOtp.findFirst({
      where: { userId: user.id, email: data.email, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (latestOtp && !isOtpExpired(latestOtp.expiresAt, now)) {
      const waitSeconds = getResendWaitSeconds(latestOtp.createdAt, now);
      if (waitSeconds > 0) {
        res.json({
          ok: true,
          message: GENERIC_OTP_SENT_MESSAGE,
          expires_in_seconds: Math.max(
            1,
            Math.ceil((latestOtp.expiresAt.getTime() - now.getTime()) / 1000),
          ),
          resend_after_seconds: waitSeconds,
        });
        return;
      }
    }

    const otp = generateNumericOtp();
    const otpHash = hashOtp(data.email, otp, env.jwtSecret);
    const expiresAt = computeOtpExpiry(now);

    const record = await prisma.$transaction(async (tx) => {
      await tx.passwordResetOtp.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: now },
      });
      return tx.passwordResetOtp.create({
        data: {
          userId: user.id,
          email: data.email,
          otpHash,
          expiresAt,
        },
      });
    });

    try {
      await sendPasswordResetOtpEmail({
        to: data.email,
        recipientName: user.fullName,
        otp,
      });
    } catch (err) {
      console.error("Failed to send password reset OTP email:", err instanceof Error ? err.message : err);
      await prisma.passwordResetOtp.delete({ where: { id: record.id } }).catch(() => undefined);
      throw new AppError(
        502,
        "Could not send the OTP email right now. Please try again in a moment.",
        "EMAIL_SEND_FAILED",
      );
    }

    res.json({
      ok: true,
      message: GENERIC_OTP_SENT_MESSAGE,
      expires_in_seconds: OTP_TTL_SECONDS,
      resend_after_seconds: OTP_RESEND_COOLDOWN_SECONDS,
    });
  }),
);

authRouter.post(
  "/verify-reset-otp",
  otpVerifyLimiter,
  asyncHandler(async (req, res) => {
    const data = parseBody(verifyResetOtpSchema, req.body);
    const now = new Date();

    const record = await prisma.passwordResetOtp.findFirst({
      where: { email: data.email, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!record) {
      throw new AppError(400, "No active OTP found. Please request a new OTP.", "OTP_NOT_FOUND");
    }
    if (isOtpExpired(record.expiresAt, now)) {
      throw new AppError(
        400,
        `OTP has expired (valid for ${OTP_TTL_MINUTES} minutes). Please request a new OTP.`,
        "OTP_EXPIRED",
      );
    }
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      throw new AppError(
        429,
        "Too many incorrect attempts. Please request a new OTP.",
        "OTP_LOCKED",
      );
    }

    if (!verifyOtpHash(data.email, data.otp, record.otpHash, env.jwtSecret)) {
      await prisma.passwordResetOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      const remaining = OTP_MAX_ATTEMPTS - (record.attempts + 1);
      throw new AppError(
        400,
        remaining > 0
          ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
          : "Invalid OTP. Please request a new OTP.",
        remaining > 0 ? "OTP_INVALID" : "OTP_LOCKED",
      );
    }

    res.json({
      ok: true,
      expires_at: record.expiresAt.toISOString(),
    });
  }),
);

authRouter.post(
  "/reset-password",
  otpVerifyLimiter,
  asyncHandler(async (req, res) => {
    const data = parseBody(resetPasswordSchema, req.body);
    const now = new Date();

    const record = await prisma.passwordResetOtp.findFirst({
      where: { email: data.email, consumedAt: null },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { id: true, role: true } } },
    });
    if (!record || record.user.role !== "CONTRACTOR") {
      throw new AppError(400, "No active OTP found. Please request a new OTP.", "OTP_NOT_FOUND");
    }
    if (isOtpExpired(record.expiresAt, now)) {
      throw new AppError(
        400,
        `OTP has expired (valid for ${OTP_TTL_MINUTES} minutes). Please request a new OTP.`,
        "OTP_EXPIRED",
      );
    }
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      throw new AppError(
        429,
        "Too many incorrect attempts. Please request a new OTP.",
        "OTP_LOCKED",
      );
    }

    if (!verifyOtpHash(data.email, data.otp, record.otpHash, env.jwtSecret)) {
      await prisma.passwordResetOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      const remaining = OTP_MAX_ATTEMPTS - (record.attempts + 1);
      throw new AppError(
        400,
        remaining > 0
          ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
          : "Invalid OTP. Please request a new OTP.",
        remaining > 0 ? "OTP_INVALID" : "OTP_LOCKED",
      );
    }

    const passwordHash = await hashPassword(data.new_password);
    const updated = await prisma.$transaction(async (tx) => {
      const claim = await tx.passwordResetOtp.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (claim.count === 0) return false;
      await tx.passwordResetOtp.updateMany({
        where: { userId: record.userId, consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      });
      return true;
    });

    if (!updated) {
      throw new AppError(400, "This OTP has already been used. Please request a new OTP.", "OTP_USED");
    }

    res.json({
      ok: true,
      message: "Password reset successfully. Please sign in with your new password.",
    });
  }),
);
