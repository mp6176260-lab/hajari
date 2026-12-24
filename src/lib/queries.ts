import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { endOfMonth, format, parse } from "date-fns";

import { ApiError, apiRequest, setCsrfToken } from "@/lib/api";
import type { AttendanceStatus, TransactionType } from "@/lib/labour";

export type AppRole = "contractor" | "worker";

export type SessionUser = {
  id: string;
  role: AppRole;
  email: string;
  username: string | null;
  full_name: string;
  business_name: string;
  phone: string | null;
};

export type Contractor = {
  id: string;
  full_name: string;
  business_name: string;
  phone: string | null;
  created_at: string;
};

export type Worker = {
  id: string;
  contractor_id: string;
  user_id: string | null;
  username: string;
  full_name: string;
  phone: string | null;
  daily_wage: number;
  opening_balance: number;
  carried_balance: number;
  is_active: boolean;
  joined_on: string;
  created_at: string;
};

export type WorkerWithBalance = Worker & {
  earned: number;
  bonus: number;
  payment: number;
  advance: number;
  deduction: number;
  balance: number;
};

export type Location = {
  id: string;
  contractor_id: string;
  name: string;
  address: string | null;
  is_active: boolean;
  created_at: string;
};

export type Attendance = {
  id: string;
  contractor_id: string;
  worker_id: string;
  location_id: string | null;
  work_date: string;
  status: AttendanceStatus;
  daily_wage: number;
  wage_amount: number;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export type Transaction = {
  id: string;
  contractor_id: string;
  worker_id: string;
  type: TransactionType;
  amount: number;
  txn_date: string;
  note: string | null;
  created_at: string;
  source?: "payment" | "advance";
};

export type Assignment = {
  id: string;
  contractor_id: string;
  worker_id: string;
  location_id: string;
  start_date: string;
  end_date: string | null;
  note: string | null;
  created_at: string;
};

export type AttendanceSummaryRow = {
  worker_id: string;
  present_days: number;
  half_days: number;
  absent_days: number;
  earned: number;
};

export function todayISO(): string {
  return format(new Date(), "yyyy-MM-dd");
}

export function currentMonth(): string {
  return format(new Date(), "yyyy-MM");
}

export function monthRange(month: string): { from: string; to: string; first: Date } {
  const first = parse(`${month}-01`, "yyyy-MM-dd", new Date());
  return { from: format(first, "yyyy-MM-dd"), to: format(endOfMonth(first), "yyyy-MM-dd"), first };
}

export const sessionQuery = () =>
  queryOptions({
    queryKey: ["session"],
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<SessionUser | null> => {
      try {
        const res = await apiRequest<{ user: SessionUser; csrfToken?: string }>("/api/auth/session");
        if (res.csrfToken) setCsrfToken(res.csrfToken);
        return res.user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
  });

export const meQuery = () =>
  queryOptions({
    queryKey: ["me"],
    queryFn: async () =>
      apiRequest<{ contractor: Contractor | null; worker: WorkerWithBalance | null }>("/api/me"),
  });

export const contractorQuery = () =>
  queryOptions({
    queryKey: ["contractor"],
    queryFn: async () => {
      const res = await apiRequest<{ contractor: Contractor | null; worker: WorkerWithBalance | null }>(
        "/api/me",
      );
      return res.contractor;
    },
  });

export const workersQuery = () =>
  queryOptions({
    queryKey: ["workers"],
    queryFn: async (): Promise<WorkerWithBalance[]> => {
      const res = await apiRequest<{ rows: WorkerWithBalance[] }>("/api/workers");
      return res.rows;
    },
  });

export const locationsQuery = () =>
  queryOptions({
    queryKey: ["locations"],
    queryFn: async (): Promise<Location[]> => {
      const res = await apiRequest<{ rows: Location[] }>("/api/locations");
      return res.rows;
    },
  });

export const attendanceForDateQuery = (date: string) =>
  queryOptions({
    queryKey: ["attendance", "date", date],
    queryFn: async (): Promise<Attendance[]> => {
      const res = await apiRequest<{ rows: Attendance[] }>("/api/attendance", { query: { date } });
      return res.rows;
    },
  });

export const workerMonthAttendanceQuery = (
  workerId: string,
  month: string,
  scope: "contractor" | "me" = "contractor",
) =>
  queryOptions({
    queryKey: ["attendance", scope, workerId, month],
    queryFn: async (): Promise<{ rows: Attendance[]; locations?: Location[] }> => {
      if (scope === "me") {
        return apiRequest<{ rows: Attendance[]; locations: Location[] }>("/api/me/attendance", {
          query: { month },
        });
      }
      return apiRequest<{ rows: Attendance[] }>(`/api/attendance/worker/${workerId}`, {
        query: { month },
      });
    },
    placeholderData: keepPreviousData,
  });

export const TXN_PAGE_SIZE = 20;

export const transactionsQuery = (
  workerId: string | null,
  page: number,
  scope: "contractor" | "me" = "contractor",
) =>
  queryOptions({
    queryKey: ["transactions", scope, workerId ?? "all", page],
    queryFn: async () => {
      if (scope === "me") {
        return apiRequest<{ rows: Transaction[]; total: number }>("/api/me/transactions", {
          query: { page },
        });
      }
      return apiRequest<{ rows: Transaction[]; total: number }>("/api/transactions", {
        query: { workerId: workerId ?? undefined, page },
      });
    },
    placeholderData: keepPreviousData,
  });

export const assignmentsQuery = (
  workerId: string | null,
  scope: "contractor" | "me" = "contractor",
) =>
  queryOptions({
    queryKey: ["assignments", scope, workerId ?? "all"],
    queryFn: async (): Promise<{ rows: Assignment[]; locations?: Location[] }> => {
      if (scope === "me") {
        return apiRequest<{ rows: Assignment[]; locations: Location[] }>("/api/me/assignments");
      }
      return apiRequest<{ rows: Assignment[] }>("/api/assignments", {
        query: { workerId: workerId ?? undefined },
      });
    },
  });

export const summaryQuery = (month: string) =>
  queryOptions({
    queryKey: ["summary", month],
    queryFn: async (): Promise<AttendanceSummaryRow[]> => {
      const res = await apiRequest<{ rows: AttendanceSummaryRow[] }>("/api/reports/attendance", {
        query: { month },
      });
      return res.rows;
    },
  });
