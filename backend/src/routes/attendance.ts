import { Router } from "express";
import { z } from "zod";
import {
  ISO_DATE_PATTERN,
  MONTH_PATTERN,
  computeWageAmount,
  monthDateBounds,
  parseDateOnly,
  toNumber,
} from "../lib/domain.js";
import { prisma } from "../lib/prisma.js";
import { serializeAttendance } from "../lib/serializers.js";
import {
  asyncHandler,
  getContractorId,
  parseBody,
  requireAuth,
  requireContractor,
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

export const attendanceRouter = Router();
attendanceRouter.use(requireAuth, requireContractor);

const statusSchema = z.enum(["PRESENT", "HALF_DAY", "ABSENT"]);

const upsertSchema = z.object({
  worker_id: z.string().uuid(),
  work_date: z.string().regex(ISO_DATE_PATTERN),
  status: statusSchema,
  location_id: z.string().uuid().nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
});

const bulkSchema = z.object({
  records: z.array(upsertSchema).min(1).max(500),
});

attendanceRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const date = z.string().regex(ISO_DATE_PATTERN).parse(req.query["date"]);
    const rows = await prisma.attendance.findMany({
      where: { contractorId, workDate: parseDateOnly(date) },
      orderBy: { createdAt: "asc" },
    });
    res.json({ rows: rows.map(serializeAttendance) });
  }),
);

attendanceRouter.get(
  "/worker/:workerId",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const workerId = z.string().uuid().parse(req.params["workerId"]);
    const month = z.string().regex(MONTH_PATTERN).parse(req.query["month"]);
    const { from, to } = monthDateBounds(month);
    const rows = await prisma.attendance.findMany({
      where: { contractorId, workerId, workDate: { gte: from, lte: to } },
      orderBy: { workDate: "desc" },
    });
    res.json({ rows: rows.map(serializeAttendance) });
  }),
);

// Upserts attendance for (worker_id, work_date): prevents duplicate attendance rows and keeps historical wage snapshot frozen on updates.
attendanceRouter.put(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const data = parseBody(upsertSchema, req.body);
    const workDate = parseDateOnly(data.work_date);

    const record = await prisma.$transaction(async (tx) => {
      const worker = await tx.worker.findFirst({ where: { id: data.worker_id, contractorId } });
      if (!worker) throw new AppError(404, "Worker not found.", "NOT_FOUND");

      if (data.location_id) {
        const loc = await tx.location.findFirst({ where: { id: data.location_id, contractorId } });
        if (!loc) throw new AppError(400, "Location not found.", "INVALID_LOCATION");
      }

      const existing = await tx.attendance.findUnique({
        where: { workerId_workDate: { workerId: worker.id, workDate } },
      });

      if (existing) {
        const snapshotWage = toNumber(existing.dailyWage);
        return tx.attendance.update({
          where: { id: existing.id },
          data: {
            status: data.status,
            wageAmount: computeWageAmount(data.status, snapshotWage),
            ...(data.location_id !== undefined ? { locationId: data.location_id } : {}),
            ...(data.note !== undefined ? { note: data.note || null } : {}),
          },
        });
      }

      const snapshotWage = toNumber(worker.dailyWage);
      return tx.attendance.create({
        data: {
          contractorId,
          workerId: worker.id,
          workDate,
          status: data.status,
          dailyWage: snapshotWage,
          wageAmount: computeWageAmount(data.status, snapshotWage),
          locationId: data.location_id ?? null,
          note: data.note || null,
        },
      });
    });

    res.json({ record: serializeAttendance(record) });
  }),
);

// Explicit create-only POST endpoint that rejects duplicates with 409 Conflict.
attendanceRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const data = parseBody(upsertSchema, req.body);
    const workDate = parseDateOnly(data.work_date);

    const worker = await prisma.worker.findFirst({ where: { id: data.worker_id, contractorId } });
    if (!worker) throw new AppError(404, "Worker not found.", "NOT_FOUND");

    if (data.location_id) {
      const loc = await prisma.location.findFirst({ where: { id: data.location_id, contractorId } });
      if (!loc) throw new AppError(400, "Location not found.", "INVALID_LOCATION");
    }

    const duplicate = await prisma.attendance.findUnique({
      where: { workerId_workDate: { workerId: worker.id, workDate } },
    });
    if (duplicate) {
      throw new AppError(409, "Attendance is already marked for this worker on that date.", "DUPLICATE_ATTENDANCE");
    }

    const snapshotWage = toNumber(worker.dailyWage);
    const record = await prisma.attendance.create({
      data: {
        contractorId,
        workerId: worker.id,
        workDate,
        status: data.status,
        dailyWage: snapshotWage,
        wageAmount: computeWageAmount(data.status, snapshotWage),
        locationId: data.location_id ?? null,
        note: data.note || null,
      },
    });
    res.status(201).json({ record: serializeAttendance(record) });
  }),
);

attendanceRouter.post(
  "/bulk",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const { records } = parseBody(bulkSchema, req.body);

    const created = await prisma.$transaction(async (tx) => {
      const workerIds = [...new Set(records.map((r) => r.worker_id))];
      const workers = await tx.worker.findMany({ where: { contractorId, id: { in: workerIds } } });
      const workerMap = new Map(workers.map((w) => [w.id, w]));
      if (workerMap.size !== workerIds.length) {
        throw new AppError(400, "One or more workers were not found.", "INVALID_WORKER");
      }

      const locIds = [...new Set(records.map((r) => r.location_id).filter((id): id is string => Boolean(id)))];
      if (locIds.length > 0) {
        const count = await tx.location.count({ where: { contractorId, id: { in: locIds } } });
        if (count !== locIds.length) {
          throw new AppError(400, "One or more locations were not found.", "INVALID_LOCATION");
        }
      }

      const saved = [];
      for (const item of records) {
        const worker = workerMap.get(item.worker_id)!;
        const workDate = parseDateOnly(item.work_date);
        const existing = await tx.attendance.findUnique({
          where: { workerId_workDate: { workerId: worker.id, workDate } },
        });
        if (existing) continue;
        const snapshotWage = toNumber(worker.dailyWage);
        saved.push(
          await tx.attendance.create({
            data: {
              contractorId,
              workerId: worker.id,
              workDate,
              status: item.status,
              dailyWage: snapshotWage,
              wageAmount: computeWageAmount(item.status, snapshotWage),
              locationId: item.location_id ?? null,
              note: item.note || null,
            },
          }),
        );
      }
      return saved;
    });

    res.status(201).json({ rows: created.map(serializeAttendance), count: created.length });
  }),
);

attendanceRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = z.string().uuid().parse(req.params["id"]);
    const existing = await prisma.attendance.findFirst({ where: { id, contractorId } });
    if (!existing) throw new AppError(404, "Attendance record not found.", "NOT_FOUND");
    await prisma.attendance.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }),
);
