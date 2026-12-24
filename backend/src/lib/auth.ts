import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { CookieOptions, Response } from "express";
import jwt from "jsonwebtoken";
import type { UserRole } from "@prisma/client";
import { env } from "../config/env.js";

export const SESSION_COOKIE_NAME = "hajri_session";
export const CSRF_COOKIE_NAME = "hajri_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";

const BCRYPT_ROUNDS = 12;

export type SessionPayload = {
  sub: string;
  role: UserRole;
};

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function signSessionToken(payload: SessionPayload): string {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"],
    algorithm: "HS256",
  });
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] });
    if (typeof decoded !== "object" || decoded === null) return null;
    const sub = decoded["sub"];
    const role = decoded["role"];
    if (typeof sub !== "string" || (role !== "CONTRACTOR" && role !== "WORKER")) {
      return null;
    }
    return { sub, role };
  } catch {
    return null;
  }
}

export function baseCookieOptions(): CookieOptions {
  return {
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: "/",
    ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
  };
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...baseCookieOptions(),
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    ...baseCookieOptions(),
    httpOnly: true,
  });
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function setCsrfCookie(res: Response, token: string): void {
  res.cookie(CSRF_COOKIE_NAME, token, {
    ...baseCookieOptions(),
    // Readable by frontend JS so it can echo the token in the X-CSRF-Token header (double-submit pattern).
    httpOnly: false,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
