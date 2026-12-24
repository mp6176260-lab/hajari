import { Router } from "express";
import { z } from "zod";
import { hashPassword } from "../lib/auth.js";
import { getBalanceSumsByWorkerIds } from "../lib/balances.js";
import {
  ISO_DATE_PATTERN,
  USERNAME_PATTERN,
  normalizeUsername,
  parseDateOnly,
} from "../lib/domain.js";
import { prisma } from "../lib/prisma.js";
import { serializeWorker } from "../lib/serializers.js";
import {
  asyncHandler,
  getContractorId,
  parseBody,
  requireAuth,
  requireContractor,
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

export const workersRouter = Router();
workersRouter.use(requireAuth, requireContractor);

const uuidSchema = z.string().uuid();
const passwordSchema = z.string().min(8, "Password must be at least 8 characters.").max(72);

const createWorkerSchema = z.object({
  username: z.string().trim().transform(normalizeUsername).refine((v) => USERNAME_PATTERN.test(v), {
    message: "Username: 3-30 characters, using letters, numbers, dot, dash or underscore.",
  }),
  password: passwordSchema,
  full_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).optional().default(""),
  daily_wage: z.coerce.number().min(0).max(10_000_000),
  opening_balance: z.coerce.number().min(-1_000_000_000).max(1_000_000_000).default(0),
  joined_on: z.string().regex(ISO_DATE_PATTERN),
});

const updateWorkerSchema = z.object({
  full_name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  daily_wage: z.coerce.number().min(0).max(10_000_000).optional(),
  opening_balance: z.coerce.number().min(-1_000_000_000).max(1_000_000_000).optional(),
  joined_on: z.string().regex(ISO_DATE_PATTERN).optional(),
  is_active: z.boolean().optional(),
});

workersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const workers = await prisma.worker.findMany({
      where: { contractorId },
      orderBy: { fullName: "asc" },
    });
    const sums = await getBalanceSumsByWorkerIds(
      workers.map((w) => w.id),
      contractorId,
    );
    res.json({ rows: workers.map((w) => serializeWorker(w, sums.get(w.id))) });
  }),
);

workersRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = uuidSchema.parse(req.params["id"]);
    const worker = await prisma.worker.findFirst({ where: { id, contractorId } });
    if (!worker) throw new AppError(404, "Worker not found.", "NOT_FOUND");
    const sums = await getBalanceSumsByWorkerIds([worker.id], contractorId);
    res.json({ worker: serializeWorker(worker, sums.get(worker.id)) });
  }),
);

workersRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const data = parseBody(createWorkerSchema, req.body);

    const existing = await prisma.user.findUnique({ where: { username: data.username } });
    if (existing) {
      throw new AppError(409, "That username is already taken.", "USERNAME_TAKEN");
    }
    const existingWorker = await prisma.worker.findUnique({ where: { username: data.username } });
    if (existingWorker) {
      throw new AppError(409, "That username is already taken.", "USERNAME_TAKEN");
    }

    const passwordHash = await hashPassword(data.password);

    const worker = await prisma.$transaction(async (tx) => {
      const workerUser = await tx.user.create({
        data: {
          role: "WORKER",
          username: data.username,
          passwordHash,
          fullName: data.full_name,
          phone: data.phone || null,
        },
      });
      return tx.worker.create({
        data: {
          contractorId,
          userId: workerUser.id,
          username: data.username,
          fullName: data.full_name,
          phone: data.phone || null,
          dailyWage: data.daily_wage,
          openingBalance: data.opening_balance,
          joinedOn: parseDateOnly(data.joined_on),
        },
      });
    });

    res.status(201).json({ worker: serializeWorker(worker) });
  }),
);

workersRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = uuidSchema.parse(req.params["id"]);
    const data = parseBody(updateWorkerSchema, req.body);

    const existing = await prisma.worker.findFirst({ where: { id, contractorId } });
    if (!existing) throw new AppError(404, "Worker not found.", "NOT_FOUND");

    const updated = await prisma.$transaction(async (tx) => {
      const w = await tx.worker.update({
        where: { id: existing.id },
        data: {
          ...(data.full_name !== undefined ? { fullName: data.full_name } : {}),
          ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
          ...(data.daily_wage !== undefined ? { dailyWage: data.daily_wage } : {}),
          ...(data.opening_balance !== undefined ? { openingBalance: data.opening_balance } : {}),
          ...(data.joined_on !== undefined ? { joinedOn: parseDateOnly(data.joined_on) } : {}),
          ...(data.is_active !== undefined ? { isActive: data.is_active } : {}),
        },
      });
      if (existing.userId && (data.full_name !== undefined || data.phone !== undefined)) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(data.full_name !== undefined ? { fullName: data.full_name } : {}),
            ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
          },
        });
      }
      return w;
    });

    const sums = await getBalanceSumsByWorkerIds([updated.id], contractorId);
    res.json({ worker: serializeWorker(updated, sums.get(updated.id)) });
  }),
);

workersRouter.patch(
  "/:id/password",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = uuidSchema.parse(req.params["id"]);
    const { password } = parseBody(z.object({ password: passwordSchema }), req.body);

    const worker = await prisma.worker.findFirst({ where: { id, contractorId } });
    if (!worker || !worker.userId) {
      throw new AppError(404, "Worker login not found.", "NOT_FOUND");
    }
    const passwordHash = await hashPassword(password);
    await prisma.user.update({ where: { id: worker.userId }, data: { passwordHash } });
    res.json({ ok: true });
  }),
);

workersRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = uuidSchema.parse(req.params["id"]);

    const worker = await prisma.worker.findFirst({ where: { id, contractorId } });
    if (!worker) throw new AppError(404, "Worker not found.", "NOT_FOUND");

    await prisma.$transaction(async (tx) => {
      await tx.worker.delete({ where: { id: worker.id } });
      if (worker.userId) {
        await tx.user.delete({ where: { id: worker.userId } });
      }
    });
    res.json({ ok: true });
  }),
);
