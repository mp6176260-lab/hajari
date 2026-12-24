import { Router } from "express";
import { z } from "zod";
import { ISO_DATE_PATTERN, parseDateOnly } from "../lib/domain.js";
import { prisma } from "../lib/prisma.js";
import { serializeAssignment } from "../lib/serializers.js";
import {
  asyncHandler,
  getContractorId,
  parseBody,
  requireAuth,
  requireContractor,
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

export const assignmentsRouter = Router();
assignmentsRouter.use(requireAuth, requireContractor);

const createSchema = z.object({
  worker_id: z.string().uuid(),
  location_id: z.string().uuid(),
  start_date: z.string().regex(ISO_DATE_PATTERN),
  end_date: z.string().regex(ISO_DATE_PATTERN).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
});

const updateSchema = z.object({
  end_date: z.string().regex(ISO_DATE_PATTERN).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
});

assignmentsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const workerId = req.query["workerId"] ? z.string().uuid().parse(req.query["workerId"]) : undefined;
    const rows = await prisma.workAssignment.findMany({
      where: { contractorId, ...(workerId ? { workerId } : {}) },
      orderBy: [{ startDate: "desc" }, { id: "asc" }],
      take: 300,
    });
    res.json({ rows: rows.map(serializeAssignment) });
  }),
);

assignmentsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const data = parseBody(createSchema, req.body);
    if (data.end_date && data.end_date < data.start_date) {
      throw new AppError(400, "End date cannot be earlier than start date.", "INVALID_DATES");
    }
    const [worker, location] = await Promise.all([
      prisma.worker.findFirst({ where: { id: data.worker_id, contractorId } }),
      prisma.location.findFirst({ where: { id: data.location_id, contractorId } }),
    ]);
    if (!worker) throw new AppError(404, "Worker not found.", "NOT_FOUND");
    if (!location) throw new AppError(404, "Location not found.", "NOT_FOUND");

    const assignment = await prisma.workAssignment.create({
      data: {
        contractorId,
        workerId: worker.id,
        locationId: location.id,
        startDate: parseDateOnly(data.start_date),
        endDate: data.end_date ? parseDateOnly(data.end_date) : null,
        note: data.note || null,
      },
    });
    res.status(201).json({ assignment: serializeAssignment(assignment) });
  }),
);

assignmentsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = z.string().uuid().parse(req.params["id"]);
    const data = parseBody(updateSchema, req.body);
    const existing = await prisma.workAssignment.findFirst({ where: { id, contractorId } });
    if (!existing) throw new AppError(404, "Assignment not found.", "NOT_FOUND");
    const newEnd =
      data.end_date === undefined ? undefined : data.end_date ? parseDateOnly(data.end_date) : null;
    if (newEnd && newEnd < existing.startDate) {
      throw new AppError(400, "End date cannot be earlier than start date.", "INVALID_DATES");
    }
    const updated = await prisma.workAssignment.update({
      where: { id: existing.id },
      data: {
        ...(newEnd !== undefined ? { endDate: newEnd } : {}),
        ...(data.note !== undefined ? { note: data.note || null } : {}),
      },
    });
    res.json({ assignment: serializeAssignment(updated) });
  }),
);

assignmentsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = z.string().uuid().parse(req.params["id"]);
    const existing = await prisma.workAssignment.findFirst({ where: { id, contractorId } });
    if (!existing) throw new AppError(404, "Assignment not found.", "NOT_FOUND");
    await prisma.workAssignment.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }),
);
