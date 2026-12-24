import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { format } from "date-fns";

import { EmptyState, PageHeader, RouteError, RouteNotFound } from "@/components/labour/shared";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/labour";
import { currentMonth, monthRange, summaryQuery, workersQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_contractor/reports")({
  validateSearch: (s: Record<string, unknown>): { month?: string } => {
    const m = s["month"];
    return typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? { month: m } : {};
  },
  loaderDeps: ({ search }) => ({ month: search.month }),
  head: () => ({
    meta: [
      { title: "Reports — Hajri" },
      { name: "description", content: "Monthly attendance and wages for each worker." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Reports — Hajri" },
      { property: "og:description", content: "Monthly attendance and wages for each worker." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, deps }) =>
    Promise.all([
      context.queryClient.ensureQueryData(workersQuery()),
      context.queryClient.ensureQueryData(summaryQuery(deps.month ?? currentMonth())),
    ]),
  component: ReportsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ReportsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const month = search.month ?? currentMonth();
  const { data: workers } = useSuspenseQuery(workersQuery());
  const { data: summary } = useSuspenseQuery(summaryQuery(month));
  const byWorker = new Map(summary.map((s) => [s.worker_id, s]));
  const rows = workers
    .filter((w) => w.is_active || byWorker.has(w.id))
    .map((w) => {
      const s = byWorker.get(w.id);
      const present = Number(s?.present_days ?? 0);
      const half = Number(s?.half_days ?? 0);
      return {
        id: w.id,
        name: w.full_name,
        present,
        half,
        absent: Number(s?.absent_days ?? 0),
        worked: present + half / 2,
        earned: Number(s?.earned ?? 0),
      };
    });
  const total = (key: "present" | "half" | "absent" | "worked" | "earned") =>
    rows.reduce((sum, r) => sum + r[key], 0);

  return (
    <>
      <PageHeader
        title="Attendance report"
        description={`Totals for ${format(monthRange(month).first, "MMMM yyyy")}`}
      >
        <div className="space-y-1">
          <Label htmlFor="r-month" className="text-xs">
            Month
          </Label>
          <Input
            id="r-month"
            type="month"
            max={currentMonth()}
            value={month}
            onChange={(e) => {
              if (e.target.value) void navigate({ to: ".", search: { month: e.target.value } });
            }}
          />
        </div>
      </PageHeader>
      {rows.length === 0 ? (
        <EmptyState>No workers to report on yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-md border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Worker</TableHead>
                <TableHead className="text-right">Present</TableHead>
                <TableHead className="text-right">Half days</TableHead>
                <TableHead className="text-right">Absent</TableHead>
                <TableHead className="text-right">Days worked</TableHead>
                <TableHead className="text-right">Wages earned</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.present}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.half}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.absent}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.worked}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(r.earned)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="font-semibold">Total</TableCell>
                <TableCell className="text-right tabular-nums">{total("present")}</TableCell>
                <TableCell className="text-right tabular-nums">{total("half")}</TableCell>
                <TableCell className="text-right tabular-nums">{total("absent")}</TableCell>
                <TableCell className="text-right tabular-nums">{total("worked")}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatMoney(total("earned"))}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </>
  );
}
