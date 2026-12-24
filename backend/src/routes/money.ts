import { Router } from "express";
import { z } from "zod";
import { ISO_DATE_PATTERN, parseDateOnly } from "../lib/domain.js";
import { prisma } from "../lib/prisma.js";
import { serializeAdvanceAsTxn, serializePaymentAsTxn } from "../lib/serializers.js";
import {
  asyncHandler,
  getContractorId,
  parseBody,
  requireAuth,
  requireContractor,
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

const TXN_PAGE_SIZE = 20;

const paymentCreateSchema = z.object({
  worker_id: z.string().uuid(),
  type: z.enum(["PAYMENT", "BONUS", "DEDUCTION"]).default("PAYMENT"),
  amount: z.coerce.number().positive("Amount must be greater than zero.").max(1_000_000_000),
  txn_date: z.string().regex(ISO_DATE_PATTERN),
  note: z.string().trim().max(200).nullable().optional(),
});

const advanceCreateSchema = z.object({
  worker_id: z.string().uuid(),
  amount: z.coerce.number().positive("Amount must be greater than zero.").max(1_000_000_000),
  txn_date: z.string().regex(ISO_DATE_PATTERN),
  note: z.string().trim().max(200).nullable().optional(),
});

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth, requireContractor);

paymentsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const workerId = req.query["workerId"] ? z.string().uuid().parse(req.query["workerId"]) : undefined;
    const rows = await prisma.payment.findMany({
      where: { contractorId, ...(workerId ? { workerId } : {}) },
      orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      take: 200,
    });
    res.json({ rows: rows.map(serializePaymentAsTxn) });
  }),
);

paymentsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const data = parseBody(paymentCreateSchema, req.body);
    const worker = await prisma.worker.findFirst({ where: { id: data.worker_id, contractorId } });
    if (!worker) throw new AppError(404, "Worker not found.", "NOT_FOUND");
    const payment = await prisma.payment.create({
      data: {
        contractorId,
        workerId: worker.id,
        type: data.type,
        amount: data.amount,
        txnDate: parseDateOnly(data.txn_date),
        note: data.note || null,
      },
    });
    res.status(201).json({ record: serializePaymentAsTxn(payment) });
  }),
);

paymentsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = z.string().uuid().parse(req.params["id"]);
    const existing = await prisma.payment.findFirst({ where: { id, contractorId } });
    if (!existing) throw new AppError(404, "Payment record not found.", "NOT_FOUND");
    await prisma.payment.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }),
);

export const advancesRouter = Router();
advancesRouter.use(requireAuth, requireContractor);

advancesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const workerId = req.query["workerId"] ? z.string().uuid().parse(req.query["workerId"]) : undefined;
    const rows = await prisma.advance.findMany({
      where: { contractorId, ...(workerId ? { workerId } : {}) },
      orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      take: 200,
    });
    res.json({ rows: rows.map(serializeAdvanceAsTxn) });
  }),
);

advancesRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const data = parseBody(advanceCreateSchema, req.body);
    const worker = await prisma.worker.findFirst({ where: { id: data.worker_id, contractorId } });
    if (!worker) throw new AppError(404, "Worker not found.", "NOT_FOUND");
    const advance = await prisma.advance.create({
      data: {
        contractorId,
        workerId: worker.id,
        amount: data.amount,
        txnDate: parseDateOnly(data.txn_date),
        note: data.note || null,
      },
    });
    res.status(201).json({ record: serializeAdvanceAsTxn(advance) });
  }),
);

advancesRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = z.string().uuid().parse(req.params["id"]);
    const existing = await prisma.advance.findFirst({ where: { id, contractorId } });
    if (!existing) throw new AppError(404, "Advance record not found.", "NOT_FOUND");
    await prisma.advance.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }),
);

// Unified transactions endpoint combining payments (PAYMENT/BONUS/DEDUCTION) and advances for the existing UI.
export const transactionsRouter = Router();
transactionsRouter.use(requireAuth, requireContractor);

const unifiedCreateSchema = z.object({
  worker_id: z.string().uuid(),
  type: z.enum(["PAYMENT", "ADVANCE", "BONUS", "DEDUCTION"]),
  amount: z.coerce.number().positive("Amount must be greater than zero.").max(1_000_000_000),
  txn_date: z.string().regex(ISO_DATE_PATTERN),
  note: z.string().trim().max(200).nullable().optional(),
});

transactionsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const workerId = req.query["workerId"] ? z.string().uuid().parse(req.query["workerId"]) : undefined;
    const page = z.coerce.number().int().min(0).default(0).parse(req.query["page"]);
    const where = { contractorId, ...(workerId ? { workerId } : {}) };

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

transactionsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const data = parseBody(unifiedCreateSchema, req.body);
    const worker = await prisma.worker.findFirst({ where: { id: data.worker_id, contractorId } });
    if (!worker) throw new AppError(404, "Worker not found.", "NOT_FOUND");

    if (data.type === "ADVANCE") {
      const advance = await prisma.advance.create({
        data: {
          contractorId,
          workerId: worker.id,
          amount: data.amount,
          txnDate: parseDateOnly(data.txn_date),
          note: data.note || null,
        },
      });
      res.status(201).json({ record: serializeAdvanceAsTxn(advance) });
      return;
    }

    const payment = await prisma.payment.create({
      data: {
        contractorId,
        workerId: worker.id,
        type: data.type,
        amount: data.amount,
        txnDate: parseDateOnly(data.txn_date),
        note: data.note || null,
      },
    });
    res.status(201).json({ record: serializePaymentAsTxn(payment) });
  }),
);

transactionsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const contractorId = getContractorId(req);
    const id = z.string().uuid().parse(req.params["id"]);
    const source = req.query["source"];

    if (source === "advance") {
      const adv = await prisma.advance.findFirst({ where: { id, contractorId } });
      if (!adv) throw new AppError(404, "Record not found.", "NOT_FOUND");
      await prisma.advance.delete({ where: { id: adv.id } });
      res.json({ ok: true });
      return;
    }

    const pay = await prisma.payment.findFirst({ where: { id, contractorId } });
    if (pay) {
      await prisma.payment.delete({ where: { id: pay.id } });
      res.json({ ok: true });
      return;
    }
    const adv = await prisma.advance.findFirst({ where: { id, contractorId } });
    if (adv) {
      await prisma.advance.delete({ where: { id: adv.id } });
      res.json({ ok: true });
      return;
    }
    throw new AppError(404, "Record not found.", "NOT_FOUND");
  }),
);
