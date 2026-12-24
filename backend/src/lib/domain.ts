import type { AttendanceStatus } from "@prisma/client";

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeWageAmount(status: AttendanceStatus, dailyWage: number): number {
  if (status === "PRESENT") return roundMoney(dailyWage);
  if (status === "HALF_DAY") return roundMoney(dailyWage / 2);
  return 0;
}

export type BalanceParts = {
  opening: number;
  carried: number;
  earned: number;
  bonus: number;
  payment: number;
  advance: number;
  deduction: number;
};

/** Positive: contractor owes worker. Negative: worker has been paid ahead. */
export function computeBalance(p: BalanceParts): number {
  return roundMoney(
    p.opening + p.carried + p.earned + p.bonus - p.payment - p.advance - p.deduction,
  );
}

/** Parses YYYY-MM-DD into a UTC midnight Date safe for Postgres @db.Date columns. */
export function parseDateOnly(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

export function formatDateOnly(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function monthDateBounds(month: string): { from: Date; to: Date } {
  const [y, m] = month.split("-").map(Number);
  const year = y ?? 1970;
  const monthIndex = (m ?? 1) - 1;
  const from = new Date(Date.UTC(year, monthIndex, 1));
  const to = new Date(Date.UTC(year, monthIndex + 1, 0));
  return { from, to };
}

export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return value;
  return Number(String(value));
}
