import type { NextFunction, Request, Response } from "express";
import type { User } from "@prisma/client";
import type { z, ZodTypeAny } from "zod";
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  SESSION_COOKIE_NAME,
  safeEqual,
  verifySessionToken,
} from "../lib/auth.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "./errorHandler.js";

declare global {
  namespace Express {
    interface Request {
      currentUser?: User;
    }
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Double-submit CSRF protection for all cookie-authenticated mutating requests. */
export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  // Allow optional server-to-server cleanup endpoint authenticated via secret header instead of cookies.
  if (req.path === "/api/admin/cleanup") {
    next();
    return;
  }
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get(CSRF_HEADER_NAME);
  if (
    typeof cookieToken !== "string" ||
    typeof headerToken !== "string" ||
    !cookieToken ||
    !safeEqual(cookieToken, headerToken)
  ) {
    next(new AppError(403, "Invalid or missing CSRF token. Refresh the page and try again.", "CSRF_INVALID"));
    return;
  }
  next();
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token !== "string" || !token) {
      throw new AppError(401, "Please sign in to continue.", "UNAUTHORIZED");
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      throw new AppError(401, "Your session has expired. Please sign in again.", "UNAUTHORIZED");
    }
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      throw new AppError(401, "Account not found. Please sign in again.", "UNAUTHORIZED");
    }
    req.currentUser = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireContractor(req: Request, _res: Response, next: NextFunction): void {
  if (!req.currentUser) {
    next(new AppError(401, "Please sign in to continue.", "UNAUTHORIZED"));
    return;
  }
  if (req.currentUser.role !== "CONTRACTOR") {
    next(new AppError(403, "Only contractors can perform this action.", "FORBIDDEN"));
    return;
  }
  next();
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch(next);
  };
}

export function parseBody<T extends ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  return schema.parse(body) as z.infer<T>;
}

export function getContractorId(req: Request): string {
  if (!req.currentUser || req.currentUser.role !== "CONTRACTOR") {
    throw new AppError(403, "Only contractors can perform this action.", "FORBIDDEN");
  }
  return req.currentUser.id;
}
