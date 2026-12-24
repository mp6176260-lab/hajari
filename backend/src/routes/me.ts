import { Router } from "express";
import { z } from "zod";
import { getBalanceSumsByWorkerIds } from "../lib/balances.js";
import { MONTH_PATTERN, monthDateBounds } from "../lib/domain.js";
import { prisma } from "../lib/prisma.js";
import {
  serializeAdvanceAsTxn,
  serializeAssignment,
  serializeAttendance,
  serializeContractor,
  serializeLocation,
  serializePaymentAsTxn,
  serializeWorker,
} from "../lib/serializers.js";
import { asyncHandler, requireAuth } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

export const meRouter = Router();
const TXN_PAGE_SIZE = 20;

// Strictly read-only endpoints scoped to the authenticated worker (no write endpoints ever exist here).
meRouter.use(requireAuth);

async function getOwnWorker(userId: string) {
  const worker = await prisma.worker.findUnique({ where: { userId } });
  if (!worker) return null;
  return worker;
}

meRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const user = req.currentUser!;
    if (user.role === "CONTRACTOR") {
      res.json({ contractor: serializeContractor(user), worker: null });
      return;
    }
    const worker = await getOwnWorker(user.id);
    if (!worker) {
      res.json({ contractor: null, worker: null });
      return;
    }
    const [contractor, sums] = await Promise.all([
      prisma.user.findUnique({ where: { id: worker.contractorId } }),
      getBalanceSumsByWorkerIds([worker.id], worker.contractorId),
    ]);
    res.json({
      contractor: contractor ? serializeContractor(contractor) : null,
      worker: serializeWorker(worker, sums.get(worker.id)),
    });
  }),
);

meRouter.get(
  "/attendance",
  asyncHandler(async (req, res) => {
    const user = req.currentUser!;
    if (user.role !== "WORKER") throw new AppError(403, "Worker access only.", "FORBIDDEN");
    const month = z.string().regex(MONTH_PATTERN).parse(req.query["month"]);
    const worker = await getOwnWorker(user.id);
    if (!worker) {
      res.json({ rows: [], locations: [] });
      return;
    }
    const { from, to } = monthDateBounds(month);
    const [rows, locations] = await Promise.all([
      prisma.attendance.findMany({
        where: { workerId: worker.id, contractorId: worker.contractorId, workDate: { gte: from, lte: to } },
        orderBy: { workDate: "desc" },
      }),
      prisma.location.findMany({
        where: { contractorId: worker.contractorId },
        orderBy: { name: "asc" },
      }),
    ]);
    res.json({
      rows: rows.map(serializeAttendance),
      locations: locations.map(serializeLocation),
    });
  }),
);

meRouter.get(
  "/transactions",
  asyncHandler(async (req, res) => {
    const user = req.currentUser!;
    if (user.role !== "WORKER") throw new AppError(403, "Worker access only.", "FORBIDDEN");
    const page = z.coerce.number().int().min(0).default(0).parse(req.query["page"]);
    const worker = await getOwnWorker(user.id);
    if (!worker) {
      res.json({ rows: [], total: 0 });
      return;
    }
    const where = { workerId: worker.id, contractorId: worker.contractorId };
    const [payments, advances, payCount, advCount] = await Promise.all([
      prisma.payment.findMany({
        where,
        orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      }),
      prisma.advance.findMany({
        where,
        orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      }),
      prisma.payment.count({ where }),
      prisma.advance.count({ where }),
    ]);
    const merged = [
      ...payments.map(serializePaymentAsTxn),
      ...advances.map(serializeAdvanceAsTxn),
    ].sort((a, b) => {
      if (a.txn_date !== b.txn_date) return b.txn_date.localeCompare(a.txn_date);
      if (a.created_at !== b.created_at) return b.created_at.localeCompare(a.created_at);
      return a.id.localeCompare(b.id);
    });
    const start = page * TXN_PAGE_SIZE;
    res.json({ rows: merged.slice(start, start + TXN_PAGE_SIZE), total: payCount + advCount });
  }),
);

meRouter.get(
  "/assignments",
  asyncHandler(async (req, res) => {
    const user = req.currentUser!;
    if (user.role !== "WORKER") throw new AppError(403, "Worker access only.", "FORBIDDEN");
    const worker = await getOwnWorker(user.id);
    if (!worker) {
      res.json({ rows: [], locations: [] });
      return;
    }
    const [rows, locations] = await Promise.all([
      prisma.workAssignment.findMany({
        where: { workerId: worker.id, contractorId: worker.contractorId },
        orderBy: [{ startDate: "desc" }, { id: "asc" }],
        take: 300,
      }),
      prisma.location.findMany({
        where: { contractorId: worker.contractorId },
        orderBy: { name: "asc" },
      }),
    ]);
    res.json({
      rows: rows.map(serializeAssignment),
      locations: locations.map(serializeLocation),
    });
  }),
);
