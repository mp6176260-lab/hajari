import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { env } from "../config/env.js";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    return;
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    res.status(400).json({
      error: first ? `${first.path.join(".") || "Input"}: ${first.message}` : "Invalid input",
      code: "VALIDATION_ERROR",
      issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: "That record already exists.", code: "CONFLICT" });
      return;
    }
    if (err.code === "P2003") {
      res.status(400).json({
        error: "Referenced record was not found or belongs to another account.",
        code: "INVALID_REFERENCE",
      });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ error: "Record not found.", code: "NOT_FOUND" });
      return;
    }
    if (err.code === "P1001" || err.code === "P1002" || err.code === "P1008") {
      res.status(503).json({
        error: "Database is waking up or temporarily unavailable. Please try again in a moment.",
        code: "DB_UNAVAILABLE",
      });
      return;
    }
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    console.error("Database initialization error:", err.message);
    res.status(503).json({
      error: "Database is waking up or temporarily unavailable. Please try again in a moment.",
      code: "DB_UNAVAILABLE",
    });
    return;
  }

  console.error("Unhandled API error:", err);
  res.status(500).json({
    error: env.isProduction
      ? "Something went wrong on the server. Please try again."
      : err instanceof Error
        ? err.message
        : "Internal server error",
    code: "INTERNAL_ERROR",
  });
}
