import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { X } from "lucide-react";

import {
  EmptyState,
  PageHeader,
  RouteError,
  RouteNotFound,
  STATUS_CLASS,
  selectClass,
  useAction,
} from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { STATUS_LABEL, formatMoney, wageFor, type AttendanceStatus } from "@/lib/labour";
import {
  assignmentsQuery,
  attendanceForDateQuery,
  locationsQuery,
  todayISO,
  workersQuery,
} from "@/lib/queries";
import { cn } from "@/lib/utils";

const STATUSES: AttendanceStatus[] = ["PRESENT", "HALF_DAY", "ABSENT"];

export const Route = createFileRoute("/_authenticated/_contractor/attendance")({
  validateSearch: (s: Record<string, unknown>): { date?: string } => {
    const d = s["date"];
    return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d } : {};
  },
  loaderDeps: ({ search }) => ({ date: search.date }),
  head: () => ({
    meta: [
      { title: "Attendance — Hajri" },
      { name: "description", content: "Mark each worker present, half day or absent for a day." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Attendance — Hajri" },
      { property: "og:description", content: "Mark each worker present, half day or absent for a day." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, deps }) =>
    Promise.all([
      context.queryClient.ensureQueryData(workersQuery()),
      context.queryClient.ensureQueryData(locationsQuery()),
      context.queryClient.ensureQueryData(assignmentsQuery(null)),
      context.queryClient.ensureQueryData(attendanceForDateQuery(deps.date ?? todayISO())),
    ]),
  component: AttendancePage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const REFRESH = ["attendance", "workers", "summary"];

function AttendancePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const date = search.date ?? todayISO();
  const { data: workers } = useSuspenseQuery(workersQuery());
  const { data: locations } = useSuspenseQuery(locationsQuery());
  const { data: assignmentsData } = useSuspenseQuery(assignmentsQuery(null));
  const assignments = assignmentsData.rows;
  const { data: records } = useSuspenseQuery(attendanceForDateQuery(date));
  const { busy, run } = useAction();

  const byWorker = new Map(records.map((r) => [r.worker_id, r]));
  const rows = workers.filter((w) => w.is_active || byWorker.has(w.id));
  // A worker's assigned site on this date is used as the starting location.
  const assignedLocation = (workerId: string): string | null =>
    assignments.find(
      (a) =>
        a.worker_id === workerId &&
        a.start_date <= date &&
        (a.end_date === null || a.end_date >= date),
    )?.location_id ?? null;

  const save = (workerId: string, status: AttendanceStatus, locationId: string | null) =>
    run(
      () =>
        apiRequest("/api/attendance", {
          method: "PUT",
          body: {
            worker_id: workerId,
            work_date: date,
            status,
            location_id: locationId,
          },
        }),
      REFRESH,
    );

  const unmarked = rows.filter((w) => w.is_active && !byWorker.has(w.id));
  const markAllPresent = () =>
    run(
      () =>
        apiRequest("/api/attendance/bulk", {
          method: "POST",
          body: {
            records: unmarked.map((w) => ({
              worker_id: w.id,
              work_date: date,
              status: "PRESENT" as const,
              location_id: assignedLocation(w.id),
            })),
          },
        }),
      REFRESH,
      `${unmarked.length} marked present`,
    );

  const wages = records.reduce((sum, r) => sum + Number(r.wage_amount ?? 0), 0);

  return (
    <>
      <PageHeader title="Attendance" description="One record per worker per day. Tap a status to save it.">
        <div className="space-y-1">
          <Label htmlFor="att-date" className="text-xs">
            Date
          </Label>
          <Input
            id="att-date"
            type="date"
            max={todayISO()}
            value={date}
            onChange={(e) => {
              if (e.target.value) void navigate({ to: ".", search: { date: e.target.value } });
            }}
          />
        </div>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border bg-card px-4 py-3 text-sm">
        <span>
          {records.length} of {rows.length} marked · wages for the day{" "}
          <span className="font-semibold">{formatMoney(wages)}</span>
        </span>
        <Button variant="outline" size="sm" disabled={busy || unmarked.length === 0} onClick={() => void markAllPresent()}>
          Mark the rest present
        </Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState>Add workers first, then mark their attendance here.</EmptyState>
      ) : (
        <ul className="divide-y rounded-md border bg-card">
          {rows.map((w) => {
            const record = byWorker.get(w.id);
            const locationId = record ? record.location_id : assignedLocation(w.id);
            return (
              <li key={w.id} className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_11rem_auto] sm:items-center" data-testid={`row-${w.username}`}>
                <div className="min-w-0">
                  <p className="truncate font-medium">{w.full_name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {record
                      ? `Earns ${formatMoney(Number(record.wage_amount ?? 0))} for this day`
                      : `${formatMoney(w.daily_wage)} a day · half day ${formatMoney(wageFor("HALF_DAY", w.daily_wage))}`}
                  </p>
                </div>
                <div className="flex gap-1" role="group" aria-label={`Status for ${w.full_name}`}>
                  {STATUSES.map((status) => (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={record?.status === status}
                      disabled={busy}
                      onClick={() => void save(w.id, status, locationId)}
                      className={cn(
                        "rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60",
                        record?.status === status
                          ? cn(STATUS_CLASS[status], "border-transparent")
                          : "bg-background text-muted-foreground hover:bg-accent",
                      )}
                    >
                      {STATUS_LABEL[status]}
                    </button>
                  ))}
                </div>
                <select
                  aria-label={`Location for ${w.full_name}`}
                  className={selectClass}
                  disabled={busy || !record}
                  value={locationId ?? ""}
                  onChange={(e) => {
                    if (record) void save(w.id, record.status, e.target.value || null);
                  }}
                >
                  <option value="">No location</option>
                  {locations
                    .filter((l) => l.is_active || l.id === locationId)
                    .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Clear attendance for ${w.full_name}`}
                  disabled={busy || !record}
                  onClick={() => {
                    if (record)
                      void run(
                        () => apiRequest(`/api/attendance/${record.id}`, { method: "DELETE" }),
                        REFRESH,
                      );
                  }}
                >
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
