// Business rules shared by the screens and the server. Keep these pure so they stay testable.
export const WORKER_EMAIL_DOMAIN = "workers.hajri.local";
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;

export type AttendanceStatus = "PRESENT" | "ABSENT" | "HALF_DAY";
export type TransactionType = "PAYMENT" | "ADVANCE" | "BONUS" | "DEDUCTION";

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: "Present",
  HALF_DAY: "Half day",
  ABSENT: "Absent",
};

export const TYPE_LABEL: Record<TransactionType, string> = {
  PAYMENT: "Payment",
  ADVANCE: "Advance",
  BONUS: "Bonus",
  DEDUCTION: "Deduction",
};

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/** Contractors sign in with an email; workers with a username that maps to a private address. */
export function loginEmailFor(identifier: string): string {
  const value = identifier.trim();
  return value.includes("@")
    ? value.toLowerCase()
    : `${normalizeUsername(value)}@${WORKER_EMAIL_DOMAIN}`;
}

/** Wage earned for one day: full for present, half for a half day, nothing for absent. */
export function wageFor(status: AttendanceStatus, dailyWage: number): number {
  if (status === "PRESENT") return dailyWage;
  if (status === "HALF_DAY") return Math.round((dailyWage / 2) * 100) / 100;
  return 0;
}

/** Effect of a transaction on what the contractor owes the worker. */
export function signedAmount(type: TransactionType, amount: number): number {
  return type === "BONUS" ? amount : -amount;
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

/** Positive: the contractor owes the worker. Negative: the worker has been paid ahead. */
export function computeBalance(p: BalanceParts): number {
  return p.opening + p.carried + p.earned + p.bonus - p.payment - p.advance - p.deduction;
}

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

export function formatMoney(value: number): string {
  return money.format(value);
}
