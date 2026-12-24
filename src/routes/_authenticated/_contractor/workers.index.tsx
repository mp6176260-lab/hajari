import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { EmptyState, PageHeader, RouteError, RouteNotFound } from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiRequest } from "@/lib/api";
import { USERNAME_PATTERN, formatMoney, normalizeUsername } from "@/lib/labour";
import { todayISO, workersQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_contractor/workers/")({
  head: () => ({
    meta: [
      { title: "Workers — Hajri" },
      { name: "description", content: "Your workers, their daily wage and balance." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Workers — Hajri" },
      { property: "og:description", content: "Your workers, their daily wage and balance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(workersQuery()),
  component: WorkersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function AddWorkerDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    full_name: "",
    username: "",
    password: "",
    phone: "",
    daily_wage: "",
    opening_balance: "0",
    joined_on: todayISO(),
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const mutation = useMutation({
    mutationFn: (payload: {
      username: string;
      password: string;
      full_name: string;
      phone: string;
      daily_wage: number;
      opening_balance: number;
      joined_on: string;
    }) => apiRequest("/api/workers", { method: "POST", body: payload }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["workers"] });
      toast.success("Worker added");
      setOpen(false);
      setForm((f) => ({ ...f, full_name: "", username: "", password: "", phone: "" }));
    },
    onError: (error) => {
      console.error("Add worker failed:", error);
      toast.error(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : "Could not add the worker. Please try again.",
      );
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const username = normalizeUsername(form.username);
    if (!USERNAME_PATTERN.test(username)) {
      toast.error("Username: 3–30 characters, using letters, numbers, dot, dash or underscore.");
      return;
    }
    mutation.mutate({
      username,
      password: form.password,
      full_name: form.full_name,
      phone: form.phone,
      daily_wage: Number(form.daily_wage) || 0,
      opening_balance: Number(form.opening_balance) || 0,
      joined_on: form.joined_on,
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> Add worker
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add worker</DialogTitle>
          <DialogDescription>
            The worker signs in with this username and password to see their own records.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="w-name">Full name</Label>
            <Input id="w-name" required maxLength={120} value={form.full_name} onChange={set("full_name")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-username">Username</Label>
            <Input id="w-username" required autoCapitalize="none" autoComplete="off" value={form.username} onChange={set("username")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-password">Password</Label>
            <Input id="w-password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set("password")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-wage">Daily wage (₹)</Label>
            <Input id="w-wage" required type="number" min="0" step="0.01" inputMode="decimal" value={form.daily_wage} onChange={set("daily_wage")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-opening">Opening balance (₹)</Label>
            <Input id="w-opening" type="number" step="0.01" inputMode="decimal" value={form.opening_balance} onChange={set("opening_balance")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-phone">Phone (optional)</Label>
            <Input id="w-phone" type="tel" maxLength={30} value={form.phone} onChange={set("phone")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-joined">Joined on</Label>
            <Input id="w-joined" required type="date" value={form.joined_on} onChange={set("joined_on")} />
          </div>
          <Button type="submit" className="sm:col-span-2" disabled={mutation.isPending}>
            {mutation.isPending ? "Adding…" : "Add worker"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function WorkersPage() {
  const { data: workers } = useSuspenseQuery(workersQuery());
  return (
    <>
      <PageHeader title="Workers" description={`${workers.length} in your team`}>
        <AddWorkerDialog />
      </PageHeader>
      {workers.length === 0 ? (
        <EmptyState>No workers yet. Add your first worker to start marking attendance.</EmptyState>
      ) : (
        <ul className="divide-y rounded-md border bg-card">
          {workers.map((w) => (
            <li key={w.id}>
              <Link
                to="/workers/$workerId"
                params={{ workerId: w.id }}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-accent/50"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {w.full_name}
                    {!w.is_active ? (
                      <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        Inactive
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    @{w.username} · {formatMoney(w.daily_wage)} a day
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn("font-semibold tabular-nums", w.balance < 0 && "text-destructive")}>
                    {formatMoney(w.balance)}
                  </p>
                  <p className="text-xs text-muted-foreground">balance</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
