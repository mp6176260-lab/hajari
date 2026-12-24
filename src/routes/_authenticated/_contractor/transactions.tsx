import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";

import {
  PageHeader,
  RouteError,
  RouteNotFound,
  TransactionList,
  selectClass,
  useAction,
} from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { TYPE_LABEL, formatMoney, type TransactionType } from "@/lib/labour";
import { todayISO, workersQuery } from "@/lib/queries";

const TYPES: TransactionType[] = ["PAYMENT", "ADVANCE", "BONUS", "DEDUCTION"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/_authenticated/_contractor/transactions")({
  validateSearch: (s: Record<string, unknown>): { worker?: string } => {
    const w = s["worker"];
    return typeof w === "string" && UUID.test(w) ? { worker: w } : {};
  },
  head: () => ({
    meta: [
      { title: "Money — Hajri" },
      { name: "description", content: "Record payments, advances, bonuses and deductions for your workers." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Money — Hajri" },
      { property: "og:description", content: "Record payments, advances, bonuses and deductions for your workers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(workersQuery()),
  component: TransactionsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function TransactionsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: workers } = useSuspenseQuery(workersQuery());
  const { busy, run } = useAction();
  const selected = workers.find((w) => w.id === search.worker);
  const [type, setType] = useState<TransactionType>("PAYMENT");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO);
  const [note, setNote] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    const ok = await run(
      () =>
        apiRequest("/api/transactions", {
          method: "POST",
          body: {
            worker_id: selected.id,
            type,
            amount: Number(amount),
            txn_date: date,
            note: note.trim() || null,
          },
        }),
      ["transactions", "workers"],
      `${TYPE_LABEL[type]} recorded`,
    );
    if (ok) {
      setAmount("");
      setNote("");
    }
  }

  return (
    <>
      <PageHeader
        title="Money"
        description="Payments, advances and deductions reduce a worker's balance. Bonuses add to it."
      />
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="text-lg">Add a record</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="t-worker">Worker</Label>
              <select
                id="t-worker"
                required
                className={selectClass}
                value={selected?.id ?? ""}
                onChange={(e) =>
                  void navigate({ to: ".", search: e.target.value ? { worker: e.target.value } : {} })
                }
              >
                <option value="">All workers</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.full_name}
                  </option>
                ))}
              </select>
              {selected ? (
                <p className="text-xs text-muted-foreground">
                  Current balance: {formatMoney(selected.balance)}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Choose a worker to add a record.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-type">Type</Label>
              <select id="t-type" className={selectClass} value={type} onChange={(e) => setType(e.target.value as TransactionType)}>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-amount">Amount (₹)</Label>
              <Input id="t-amount" required type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-date">Date</Label>
              <Input id="t-date" required type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="t-note">Note (optional)</Label>
              <Input id="t-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={busy || !selected}>
                Save record
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <h2 className="mb-3 text-lg font-semibold">
        {selected ? `Records for ${selected.full_name}` : "All records"}
      </h2>
      <TransactionList key={selected?.id ?? "all"} workerId={selected?.id ?? null} canDelete showWorker={!selected} />
    </>
  );
}
