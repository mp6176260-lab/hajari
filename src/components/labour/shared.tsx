import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { addMonths, format, getDay, getDaysInMonth, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError, apiRequest, setCsrfToken } from "@/lib/api";
import {
  STATUS_LABEL,
  TYPE_LABEL,
  formatMoney,
  signedAmount,
  type AttendanceStatus,
} from "@/lib/labour";
import {
  TXN_PAGE_SIZE,
  assignmentsQuery,
  currentMonth,
  locationsQuery,
  monthRange,
  todayISO,
  transactionsQuery,
  workerMonthAttendanceQuery,
  workersQuery,
  type WorkerWithBalance,
} from "@/lib/queries";
import { cn } from "@/lib/utils";

export const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50";

export const STATUS_CLASS: Record<AttendanceStatus, string> = {
  PRESENT: "bg-present text-present-foreground",
  HALF_DAY: "bg-half text-half-foreground",
  ABSENT: "bg-absent text-absent-foreground",
};

export function formatDate(iso: string): string {
  return format(parseISO(iso), "d MMM yyyy");
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  );
}

export function StatusPill({ status }: { status: AttendanceStatus }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
        STATUS_CLASS[status],
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

/** Runs an API mutation, shows a plain error message on failure and refreshes the affected queries. */
export function useAction() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function run(
    change: () => Promise<unknown>,
    refresh: string[],
    success?: string,
  ): Promise<boolean> {
    setBusy(true);
    try {
      await change();
      await Promise.all(refresh.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      if (success) toast.success(success);
      return true;
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : "Could not save. Please try again.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}

export function useSignOut(role?: "contractor" | "worker") {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async function signOut() {
    await queryClient.cancelQueries();
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch (error) {
      console.error("Logout request failed:", error);
    }
    setCsrfToken(null);
    queryClient.clear();
    await navigate({ to: "/auth", search: role ? { role } : {}, replace: true });
  };
}

export function ConfirmButton({
  title,
  description,
  confirmLabel = "Delete",
  onConfirm,
  children,
}: {
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  children: ReactNode;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-semibold">This page didn't load</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {error instanceof ApiError ? error.message : "Check your connection and try again."}
      </p>
      <Button
        className="mt-6"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This record doesn't exist or isn't yours to view.
      </p>
      <Button asChild className="mt-6">
        <Link to="/dashboard">Back to dashboard</Link>
      </Button>
    </div>
  );
}

export function BalanceCard({
  worker,
  title = "Balance",
}: {
  worker: WorkerWithBalance;
  title?: string;
}) {
  const rows: Array<[string, number]> = [
    ["Opening balance", worker.opening_balance],
    ["Carried forward from older records", worker.carried_balance],
    ["Wages earned", worker.earned],
    ["Bonuses", worker.bonus],
    ["Payments", -worker.payment],
    ["Advances", -worker.advance],
    ["Deductions", -worker.deduction],
  ];
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <p
          className={cn(
            "font-display text-4xl font-semibold",
            worker.balance < 0 && "text-destructive",
          )}
          data-testid="balance-total"
        >
          {formatMoney(worker.balance)}
        </p>
        <p className="text-sm text-muted-foreground">
          {worker.balance > 0
            ? "Still to be paid to the worker."
            : worker.balance < 0
              ? "Paid ahead of wages earned."
              : "Fully settled."}
        </p>
      </CardHeader>
      <CardContent>
        <dl className="divide-y text-sm">
          {rows
            .filter(([label, value]) => value !== 0 || label === "Wages earned")
            .map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium tabular-nums">{formatMoney(value)}</dd>
              </div>
            ))}
        </dl>
      </CardContent>
    </Card>
  );
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function AttendanceCalendar({
  workerId,
  showDailyList = false,
  scope = "contractor",
}: {
  workerId: string;
  showDailyList?: boolean;
  scope?: "contractor" | "me";
}) {
  const [month, setMonth] = useState(currentMonth);
  const { data } = useQuery(workerMonthAttendanceQuery(workerId, month, scope));
  const { data: contractorLocations } = useQuery({
    ...locationsQuery(),
    enabled: showDailyList && scope === "contractor",
  });
  const locations = data?.locations ?? contractorLocations ?? [];
  const locationNames = new Map(locations.map((l) => [l.id, l.name]));
  const rows = data?.rows ?? [];
  const byDate = new Map(rows.map((row) => [row.work_date, row]));
  const sortedRows = showDailyList
    ? [...rows].sort((a, b) => b.work_date.localeCompare(a.work_date))
    : [];
  const { first } = monthRange(month);
  const days = Array.from({ length: getDaysInMonth(first) }, (_, i) => i + 1);
  const count = (status: AttendanceStatus) => rows.filter((r) => r.status === status).length;
  const earned = rows.reduce((sum, r) => sum + Number(r.wage_amount ?? 0), 0);
  const shift = (by: number) => setMonth(format(addMonths(first, by), "yyyy-MM"));

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-lg">Attendance</CardTitle>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => shift(-1)}>
            <ChevronLeft />
          </Button>
          <span className="w-28 text-center text-sm font-medium">{format(first, "MMMM yyyy")}</span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next month"
            disabled={month >= currentMonth()}
            onClick={() => shift(1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: getDay(first) }, (_, i) => (
            <div key={`blank-${i}`} />
          ))}
          {days.map((day) => {
            const iso = `${month}-${String(day).padStart(2, "0")}`;
            const row = byDate.get(iso);
            return (
              <div
                key={iso}
                aria-label={`${formatDate(iso)}: ${row ? STATUS_LABEL[row.status] : "Not marked"}`}
                className={cn(
                  "flex aspect-square items-center justify-center rounded-md text-sm font-medium",
                  row ? STATUS_CLASS[row.status] : "bg-muted/60 text-muted-foreground",
                )}
              >
                {day}
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="flex items-center gap-1.5">
            <StatusPill status="PRESENT" /> {count("PRESENT")}
          </span>
          <span className="flex items-center gap-1.5">
            <StatusPill status="HALF_DAY" /> {count("HALF_DAY")}
          </span>
          <span className="flex items-center gap-1.5">
            <StatusPill status="ABSENT" /> {count("ABSENT")}
          </span>
          <span className="ml-auto text-muted-foreground">
            Earned this month:{" "}
            <span className="font-semibold text-foreground">{formatMoney(earned)}</span>
          </span>
        </div>
        {showDailyList ? (
          <div className="mt-6 border-t pt-4">
            <h3 className="mb-3 text-sm font-semibold">Daily log ({format(first, "MMMM yyyy")})</h3>
            {sortedRows.length === 0 ? (
              <EmptyState>No attendance marked for this month yet.</EmptyState>
            ) : (
              <ul className="divide-y rounded-md border bg-card">
                {sortedRows.map((row) => (
                  <li
                    key={row.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{formatDate(row.work_date)}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {row.location_id ? (locationNames.get(row.location_id) ?? "Site") : "No site"}
                        {row.note ? ` · ${row.note}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <StatusPill status={row.status} />
                      <span className="w-16 text-right text-sm font-semibold tabular-nums">
                        {formatMoney(Number(row.wage_amount ?? 0))}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function TransactionList({
  workerId,
  canDelete,
  showWorker,
  scope = "contractor",
}: {
  workerId: string | null;
  canDelete: boolean;
  showWorker: boolean;
  scope?: "contractor" | "me";
}) {
  const [page, setPage] = useState(0);
  const { data } = useQuery(transactionsQuery(workerId, page, scope));
  const { data: workers } = useQuery({ ...workersQuery(), enabled: showWorker && scope === "contractor" });
  const names = new Map((workers ?? []).map((w) => [w.id, w.full_name]));
  const { run } = useAction();
  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / TXN_PAGE_SIZE));

  if (data && rows.length === 0 && page === 0) {
    return <EmptyState>No money records yet.</EmptyState>;
  }
  return (
    <div>
      <ul className="divide-y rounded-md border bg-card">
        {rows.map((txn) => {
          const signed = signedAmount(txn.type, Number(txn.amount));
          return (
            <li
              key={txn.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {TYPE_LABEL[txn.type]}
                  {showWorker ? ` · ${names.get(txn.worker_id) ?? "Worker"}` : ""}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatDate(txn.txn_date)}
                  {txn.note ? ` · ${txn.note}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={cn(
                    "text-sm font-semibold tabular-nums",
                    signed > 0 ? "text-present-foreground" : "text-foreground",
                  )}
                >
                  {signed > 0 ? "+" : "−"}
                  {formatMoney(Math.abs(signed))}
                </span>
                {canDelete ? (
                  <ConfirmButton
                    title="Delete this record?"
                    description="The worker's balance will be recalculated without it. This cannot be undone."
                    onConfirm={() => {
                      setPage(0);
                      void run(
                        () =>
                          apiRequest(`/api/transactions/${txn.id}`, {
                            method: "DELETE",
                            query: { source: txn.source },
                          }),
                        ["transactions", "workers"],
                        "Record deleted",
                      );
                    }}
                  >
                    <Button variant="ghost" size="icon" aria-label="Delete record">
                      <Trash2 />
                    </Button>
                  </ConfirmButton>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <div className="mt-3 flex items-center justify-between text-sm">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Newer
          </Button>
          <span className="text-muted-foreground">
            Page {page + 1} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            Older
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function AssignmentList({
  workerId,
  manage,
  scope = "contractor",
}: {
  workerId: string | null;
  manage: boolean;
  scope?: "contractor" | "me";
}) {
  const { data } = useQuery(assignmentsQuery(workerId, scope));
  const { data: contractorLocations } = useQuery({
    ...locationsQuery(),
    enabled: scope === "contractor",
  });
  const { data: workers } = useQuery({
    ...workersQuery(),
    enabled: workerId === null && scope === "contractor",
  });
  const locations = data?.locations ?? contractorLocations ?? [];
  const locationNames = new Map(locations.map((l) => [l.id, l.name]));
  const workerNames = new Map((workers ?? []).map((w) => [w.id, w.full_name]));
  const { run } = useAction();
  const today = todayISO();
  const rows = data?.rows ?? [];

  if (data && rows.length === 0) return <EmptyState>No work locations assigned yet.</EmptyState>;
  return (
    <ul className="divide-y rounded-md border bg-card">
      {rows.map((a) => {
        const active = a.start_date <= today && (a.end_date === null || a.end_date >= today);
        return (
          <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {locationNames.get(a.location_id) ?? "Location"}
                {workerId === null ? ` · ${workerNames.get(a.worker_id) ?? "Worker"}` : ""}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {formatDate(a.start_date)} – {a.end_date ? formatDate(a.end_date) : "ongoing"}
                {a.note ? ` · ${a.note}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  active ? "bg-present text-present-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {active ? "Active" : a.start_date > today ? "Upcoming" : "Ended"}
              </span>
              {manage && active ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void run(
                      () =>
                        apiRequest(`/api/assignments/${a.id}`, {
                          method: "PATCH",
                          body: { end_date: today },
                        }),
                      ["assignments"],
                      "Assignment ended today",
                    )
                  }
                >
                  End today
                </Button>
              ) : null}
              {manage ? (
                <ConfirmButton
                  title="Delete this assignment?"
                  description="It will be removed from the worker's location history."
                  onConfirm={() =>
                    void run(
                      () => apiRequest(`/api/assignments/${a.id}`, { method: "DELETE" }),
                      ["assignments"],
                      "Assignment deleted",
                    )
                  }
                >
                  <Button variant="ghost" size="icon" aria-label="Delete assignment">
                    <Trash2 />
                  </Button>
                </ConfirmButton>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
