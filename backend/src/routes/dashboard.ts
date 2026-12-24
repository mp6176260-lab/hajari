import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { safeEqual } from "../lib/auth.js";
import { getBalanceSumsByWorkerIds } from "../lib/balances.js";
import {
  ISO_DATE_PATTERN,
  MONTH_PATTERN,
  monthDateBounds,
  parseDateOnly,
  roundMoney,
  toNumber,
} from "../lib/domain.js";
import { prisma } from "../lib/prisma.js";
import { serializeAttendance, serializeWorker } from "../lib/serializers.js";
import { asyncHandler, getContractorId, requireAuth, requireContractor } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth, requireContractor);

dashboardRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const dateParam = req.query["date"]
      ? z.string().regex(ISO_DATE_PATTERN).parse(req.query["date"])
      : new Date().toISOString().slice(0, 10);
    const workDate = parseDateOnly(dateParam);

    const [workers, attendance] = await Promise.all([
      prisma.worker.findMany({ where: { contractorId }, orderBy: { fullName: "asc" } }),
      prisma.attendance.findMany({ where: { contractorId, workDate } }),
    ]);
    const sums = await getBalanceSumsByWorkerIds(
      workers.map((w) => w.id),
      contractorId,
    );
    const workerRows = workers.map((w) => serializeWorker(w, sums.get(w.id)));
    const active = workerRows.filter((w) => w.is_active);
    const markedIds = new Set(attendance.map((a) => a.workerId));
    const count = (status: string) => attendance.filter((a) => a.status === status).length;

    res.json({
      date: dateParam,
      present: count("PRESENT"),
      half_day: count("HALF_DAY"),
      absent: count("ABSENT"),
      not_marked: active.filter((w) => !markedIds.has(w.id)).length,
      active_workers: active.length,
      due_to_workers: roundMoney(workerRows.reduce((s, w) => s + Math.max(w.balance, 0), 0)),
      paid_ahead: roundMoney(workerRows.reduce((s, w) => s + Math.max(-w.balance, 0), 0)),
      workers: workerRows,
      attendance: attendance.map(serializeAttendance),
    });
  }),
);

export const reportsRouter = Router();
reportsRouter.use(requireAuth, requireContractor);

reportsRouter.get(
  "/attendance",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const month = z.string().regex(MONTH_PATTERN).parse(req.query["month"]);
    const { from, to } = monthDateBounds(month);

    const records = await prisma.attendance.findMany({
      where: { contractorId, workDate: { gte: from, lte: to } },
      select: { workerId: true, status: true, wageAmount: true },
    });

    const summary = new Map<
      string,
      { worker_id: string; present_days: number; half_days: number; absent_days: number; earned: number }
    >();

    for (const r of records) {
      let row = summary.get(r.workerId);
      if (!row) {
        row = { worker_id: r.workerId, present_days: 0, half_days: 0, absent_days: 0, earned: 0 };
        summary.set(r.workerId, row);
      }
      if (r.status === "PRESENT") row.present_days += 1;
      else if (r.status === "HALF_DAY") row.half_days += 1;
      else row.absent_days += 1;
      row.earned = roundMoney(row.earned + toNumber(r.wageAmount));
    }

    res.json({ rows: [...summary.values()] });
  }),
);

export const adminRouter = Router();

// Protected 8-month retention cleanup: folds removed attendance/payments/advances into workers.carriedBalance inside a transaction.
adminRouter.post(
  "/cleanup",
  asyncHandler(async (req, res) => {
    if (!env.adminCleanupKey) {
      throw new AppError(403, "Cleanup endpoint is not configured.", "DISABLED");
    }
    const provided = req.get("x-admin-cleanup-key") ?? "";
    if (!provided || !safeEqual(provided, env.adminCleanupKey)) {
      throw new AppError(403, "Forbidden.", "FORBIDDEN");
    }

    const cutoff = new Date();
    cutoff.setUTCMonth(cutoff.getUTCMonth() - 8);

    const result = await prisma.$transaction(async (tx) => {
      const oldAtt = await tx.attendance.findMany({ where: { workDate: { lt: cutoff } } });
      const oldPay = await tx.payment.findMany({ where: { txnDate: { lt: cutoff } } });
      const oldAdv = await tx.advance.findMany({ where: { txnDate: { lt: cutoff } } });

      const deltaByWorker = new Map<string, number>();
      const add = (workerId: string, amount: number) =>
        deltaByWorker.set(workerId, roundMoney((deltaByWorker.get(workerId) ?? 0) + amount));

      for (const a of oldAtt) add(a.workerId, toNumber(a.wageAmount));
      for (const p of oldPay) add(p.workerId, p.type === "BONUS" ? toNumber(p.amount) : -toNumber(p.amount));
      for (const a of oldAdv) add(a.workerId, -toNumber(a.amount));

      for (const [workerId, delta] of deltaByWorker.entries()) {
        if (delta !== 0) {
          await tx.worker.update({
            where: { id: workerId },
            data: { carriedBalance: { increment: delta } },
          });
        }
      }

      const [delAtt, delPay, delAdv, delAsg] = await Promise.all([
        tx.attendance.deleteMany({ where: { workDate: { lt: cutoff } } }),
        tx.payment.deleteMany({ where: { txnDate: { lt: cutoff } } }),
        tx.advance.deleteMany({ where: { txnDate: { lt: cutoff } } }),
        tx.workAssignment.deleteMany({ where: { endDate: { not: null, lt: cutoff } } }),
      ]);

      return {
        cutoff: cutoff.toISOString().slice(0, 10),
        attendance: delAtt.count,
        payments: delPay.count,
        advances: delAdv.count,
        assignments: delAsg.count,
      };
    });

    res.json(result);
  }),
);
