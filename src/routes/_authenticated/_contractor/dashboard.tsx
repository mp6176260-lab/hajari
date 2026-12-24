import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";

import {
  PageHeader,
  RouteError,
  RouteNotFound,
  TransactionList,
  formatDate,
} from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/labour";
import { attendanceForDateQuery, todayISO, workersQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_contractor/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Hajri" },
      { name: "description", content: "Today's attendance and what you owe your workers." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Dashboard — Hajri" },
      { property: "og:description", content: "Today's attendance and what you owe your workers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(workersQuery()),
      context.queryClient.ensureQueryData(attendanceForDateQuery(todayISO())),
    ]),
  component: Dashboard,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className={`rounded-xl border p-4 ${tone ?? "bg-card"}`}>
      <p className="text-xs font-medium tracking-wide uppercase opacity-80">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Dashboard() {
  const today = todayISO();
  const { data: workers } = useSuspenseQuery(workersQuery());
  const { data: attendance } = useSuspenseQuery(attendanceForDateQuery(today));
  const active = workers.filter((w) => w.is_active);
  const count = (status: string) => attendance.filter((a) => a.status === status).length;
  const markedIds = new Set(attendance.map((a) => a.worker_id));
  const unmarked = active.filter((w) => !markedIds.has(w.id)).length;
  const due = workers.reduce((sum, w) => sum + Math.max(w.balance, 0), 0);
  const ahead = workers.reduce((sum, w) => sum + Math.max(-w.balance, 0), 0);

  return (
    <>
      <PageHeader title="Dashboard" description={`Today, ${formatDate(today)}`}>
        <Button asChild>
          <Link to="/attendance">Mark today's attendance</Link>
        </Button>
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Present" value={count("PRESENT")} tone="bg-present text-present-foreground border-transparent" />
        <Stat label="Half day" value={count("HALF_DAY")} tone="bg-half text-half-foreground border-transparent" />
        <Stat label="Absent" value={count("ABSENT")} tone="bg-absent text-absent-foreground border-transparent" />
        <Stat label="Not marked" value={unmarked} />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Stat label="Active workers" value={active.length} />
        <Stat label="Due to workers" value={formatMoney(due)} />
        <Stat label="Paid ahead" value={formatMoney(ahead)} />
      </div>
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Latest money records</h2>
          <Link to="/transactions" className="text-sm text-primary underline-offset-4 hover:underline">
            See all
          </Link>
        </div>
        <TransactionList workerId={null} canDelete={false} showWorker />
      </section>
    </>
  );
}
