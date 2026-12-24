import type { Advance, Attendance, Location, Payment, User, Worker, WorkAssignment } from "@prisma/client";
import { computeBalance, formatDateOnly, toNumber } from "./domain.js";

export type BalanceSums = {
  earned: number;
  bonus: number;
  payment: number;
  advance: number;
  deduction: number;
};

export function serializeUser(user: User) {
  return {
    id: user.id,
    role: user.role === "CONTRACTOR" ? ("contractor" as const) : ("worker" as const),
    email: user.email ?? "",
    username: user.username ?? null,
    full_name: user.fullName,
    business_name: user.businessName ?? "",
    phone: user.phone ?? null,
  };
}

export function serializeContractor(user: User) {
  return {
    id: user.id,
    full_name: user.fullName,
    business_name: user.businessName ?? "",
    phone: user.phone ?? null,
    created_at: user.createdAt.toISOString(),
  };
}

export function serializeWorker(worker: Worker, sums?: BalanceSums) {
  const opening = toNumber(worker.openingBalance);
  const carried = toNumber(worker.carriedBalance);
  const earned = sums?.earned ?? 0;
  const bonus = sums?.bonus ?? 0;
  const payment = sums?.payment ?? 0;
  const advance = sums?.advance ?? 0;
  const deduction = sums?.deduction ?? 0;
  return {
    id: worker.id,
    contractor_id: worker.contractorId,
    user_id: worker.userId,
    username: worker.username,
    full_name: worker.fullName,
    phone: worker.phone,
    daily_wage: toNumber(worker.dailyWage),
    opening_balance: opening,
    carried_balance: carried,
    is_active: worker.isActive,
    joined_on: formatDateOnly(worker.joinedOn),
    created_at: worker.createdAt.toISOString(),
    earned,
    bonus,
    payment,
    advance,
    deduction,
    balance: computeBalance({ opening, carried, earned, bonus, payment, advance, deduction }),
  };
}

export function serializeLocation(location: Location) {
  return {
    id: location.id,
    contractor_id: location.contractorId,
    name: location.name,
    address: location.address,
    is_active: location.isActive,
    created_at: location.createdAt.toISOString(),
  };
}

export function serializeAttendance(record: Attendance) {
  return {
    id: record.id,
    contractor_id: record.contractorId,
    worker_id: record.workerId,
    location_id: record.locationId,
    work_date: formatDateOnly(record.workDate),
    status: record.status,
    daily_wage: toNumber(record.dailyWage),
    wage_amount: toNumber(record.wageAmount),
    note: record.note,
    created_at: record.createdAt.toISOString(),
    updated_at: record.updatedAt.toISOString(),
  };
}

export function serializeAssignment(assignment: WorkAssignment) {
  return {
    id: assignment.id,
    contractor_id: assignment.contractorId,
    worker_id: assignment.workerId,
    location_id: assignment.locationId,
    start_date: formatDateOnly(assignment.startDate),
    end_date: assignment.endDate ? formatDateOnly(assignment.endDate) : null,
    note: assignment.note,
    created_at: assignment.createdAt.toISOString(),
  };
}

export function serializePaymentAsTxn(payment: Payment) {
  return {
    id: payment.id,
    contractor_id: payment.contractorId,
    worker_id: payment.workerId,
    type: payment.type,
    amount: toNumber(payment.amount),
    txn_date: formatDateOnly(payment.txnDate),
    note: payment.note,
    created_at: payment.createdAt.toISOString(),
    source: "payment" as const,
  };
}

export function serializeAdvanceAsTxn(advance: Advance) {
  return {
    id: advance.id,
    contractor_id: advance.contractorId,
    worker_id: advance.workerId,
    type: "ADVANCE" as const,
    amount: toNumber(advance.amount),
    txn_date: formatDateOnly(advance.txnDate),
    note: advance.note,
    created_at: advance.createdAt.toISOString(),
    source: "advance" as const,
  };
}
