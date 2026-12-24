import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { serializeLocation } from "../lib/serializers.js";
import {
  asyncHandler,
  getContractorId,
  parseBody,
  requireAuth,
  requireContractor,
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

export const locationsRouter = Router();
locationsRouter.use(requireAuth, requireContractor);

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().max(250).nullable().optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  address: z.string().trim().max(250).nullable().optional(),
  is_active: z.boolean().optional(),
});

locationsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const rows = await prisma.location.findMany({
      where: { contractorId },
      orderBy: { name: "asc" },
    });
    res.json({ rows: rows.map(serializeLocation) });
  }),
);

locationsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const data = parseBody(createSchema, req.body);
    const location = await prisma.location.create({
      data: { contractorId, name: data.name, address: data.address || null },
    });
    res.status(201).json({ location: serializeLocation(location) });
  }),
);

locationsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = z.string().uuid().parse(req.params["id"]);
    const data = parseBody(updateSchema, req.body);
    const existing = await prisma.location.findFirst({ where: { id, contractorId } });
    if (!existing) throw new AppError(404, "Location not found.", "NOT_FOUND");
    const updated = await prisma.location.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.address !== undefined ? { address: data.address || null } : {}),
        ...(data.is_active !== undefined ? { isActive: data.is_active } : {}),
      },
    });
    res.json({ location: serializeLocation(updated) });
  }),
);

locationsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = z.string().uuid().parse(req.params["id"]);
    const existing = await prisma.location.findFirst({ where: { id, contractorId } });
    if (!existing) throw new AppError(404, "Location not found.", "NOT_FOUND");
    await prisma.location.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }),
);
