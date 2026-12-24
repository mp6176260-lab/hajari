import { useState, type FormEvent } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  AssignmentList,
  AttendanceCalendar,
  BalanceCard,
  ConfirmButton,
  PageHeader,
  RouteError,
  RouteNotFound,
  TransactionList,
  useAction,
} from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ApiError, apiRequest } from "@/lib/api";
import { workersQuery, type WorkerWithBalance } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_contractor/workers/$workerId")({
  head: () => ({
    meta: [
      { title: "Worker — Hajri" },
      { name: "description", content: "A worker's details, attendance, balance and money records." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Worker — Hajri" },
      { property: "og:description", content: "A worker's details, attendance, balance and money records." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context, params }) => {
    const workers = await context.queryClient.ensureQueryData(workersQuery());
    if (!workers.some((w) => w.id === params.workerId)) throw notFound();
  },
  component: WorkerPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function DetailsForm({ worker }: { worker: WorkerWithBalance }) {
  const { busy, run } = useAction();
  const [form, setForm] = useState({
    full_name: worker.full_name,
    phone: worker.phone ?? "",
    daily_wage: String(worker.daily_wage),
    opening_balance: String(worker.opening_balance),
    joined_on: worker.joined_on,
    is_active: worker.is_active,
  });
  const set = (key: "full_name" | "phone" | "daily_wage" | "opening_balance" | "joined_on") =>
    (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void run(
      () =>
        apiRequest(`/api/workers/${worker.id}`, {
          method: "PATCH",
          body: {
            full_name: form.full_name.trim(),
            phone: form.phone.trim() || null,
            daily_wage: Number(form.daily_wage) || 0,
            opening_balance: Number(form.opening_balance) || 0,
            joined_on: form.joined_on,
            is_active: form.is_active,
          },
        }),
      ["workers"],
      "Details saved",
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="d-name">Full name</Label>
            <Input id="d-name" required maxLength={120} value={form.full_name} onChange={set("full_name")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="d-wage">Daily wage (₹)</Label>
            <Input id="d-wage" required type="number" min="0" step="0.01" value={form.daily_wage} onChange={set("daily_wage")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="d-opening">Opening balance (₹)</Label>
            <Input id="d-opening" type="number" step="0.01" value={form.opening_balance} onChange={set("opening_balance")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="d-phone">Phone</Label>
            <Input id="d-phone" type="tel" maxLength={30} value={form.phone} onChange={set("phone")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="d-joined">Joined on</Label>
            <Input id="d-joined" required type="date" value={form.joined_on} onChange={set("joined_on")} />
          </div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Switch id="d-active" checked={form.is_active} onCheckedChange={(v) => setForm((f) => ({ ...f, is_active: v }))} />
            <Label htmlFor="d-active">Active (shown when marking attendance)</Label>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            A new daily wage applies to days marked from now on. Days already marked keep the wage
            they were marked with.
          </p>
          <Button type="submit" disabled={busy} className="sm:col-span-2 sm:w-fit">
            {busy ? "Saving…" : "Save details"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function AccessCard({ worker }: { worker: WorkerWithBalance }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const passwordMutation = useMutation({
    mutationFn: (newPassword: string) =>
      apiRequest(`/api/workers/${worker.id}/password`, {
        method: "PATCH",
        body: { password: newPassword },
      }),
    onSuccess: () => {
      setPassword("");
      toast.success("New password set");
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Could not set the password. Please try again.",
      ),
  });
  const deleteMutation = useMutation({
    mutationFn: () => apiRequest(`/api/workers/${worker.id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast.success("Worker deleted");
      await navigate({ to: "/workers" });
      await queryClient.invalidateQueries();
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete the worker. Please try again.",
      ),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Sign-in</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm">
          Username: <span className="font-semibold">{worker.username}</span>
        </p>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            passwordMutation.mutate(password);
          }}
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="new-password">New password</Label>
            <Input id="new-password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <Button type="submit" variant="outline" disabled={passwordMutation.isPending}>
            Set password
          </Button>
        </form>
        <div className="border-t pt-4">
          <ConfirmButton
            title={`Delete ${worker.full_name}?`}
            description="This removes the worker's sign-in and all of their attendance, money and assignment records. This cannot be undone. To keep the history, switch the worker to inactive instead."
            confirmLabel="Delete worker"
            onConfirm={() => deleteMutation.mutate()}
          >
            <Button variant="destructive" size="sm" disabled={deleteMutation.isPending}>
              Delete worker
            </Button>
          </ConfirmButton>
        </div>
      </CardContent>
    </Card>
  );
}

function WorkerPage() {
  const { workerId } = Route.useParams();
  const { data: workers } = useSuspenseQuery(workersQuery());
  const worker = workers.find((w) => w.id === workerId);
  if (!worker) return <RouteNotFound />;

  return (
    <>
      <PageHeader title={worker.full_name} description={worker.is_active ? "Active worker" : "Inactive worker"}>
        <Button asChild variant="outline">
          <Link to="/workers">All workers</Link>
        </Button>
        <Button asChild>
          <Link to="/transactions" search={{ worker: worker.id }}>
            Add money record
          </Link>
        </Button>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <BalanceCard worker={worker} />
        <AttendanceCalendar workerId={worker.id} />
        <DetailsForm key={worker.id} worker={worker} />
        <AccessCard worker={worker} />
      </div>
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Money records</h2>
        <TransactionList workerId={worker.id} canDelete showWorker={false} />
      </section>
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Work locations</h2>
        <AssignmentList workerId={worker.id} manage />
      </section>
    </>
  );
}
