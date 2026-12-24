import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CalendarCheck, History, Lock, LogOut, Wallet } from "lucide-react";

import {
  AssignmentList,
  AttendanceCalendar,
  BalanceCard,
  RouteError,
  RouteNotFound,
  TransactionList,
  useSignOut,
} from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatMoney } from "@/lib/labour";
import { meQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

// A worker's own records, strictly view only. Backend enforces read-only access for worker role.
export const Route = createFileRoute("/_authenticated/me")({
  beforeLoad: ({ context }) => {
    if (context.role === "contractor") throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "My records — Hajri" },
      { name: "description", content: "Your attendance, balance, payments and work locations." },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(meQuery()),
  component: MePage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function MePage() {
  const signOut = useSignOut("worker");
  const { data } = useSuspenseQuery(meQuery());
  const me = data.worker;
  const contractor = data.contractor;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <div className="min-w-0">
            <span className="font-display text-2xl font-bold text-primary">Hajri</span>
            <p className="truncate text-xs text-muted-foreground">
              {contractor?.business_name ?? ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <Lock className="size-3" aria-hidden />
              Read only
            </span>
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              <LogOut /> Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        {me ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold sm:text-3xl">{me.full_name}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  @{me.username} · Daily wage {formatMoney(me.daily_wage)} · View only
                </p>
              </div>
              <div className="rounded-lg border bg-card px-4 py-2 text-right">
                <p className="text-xs text-muted-foreground">Available balance</p>
                <p
                  className={cn(
                    "font-display text-2xl font-semibold tabular-nums",
                    me.balance < 0 && "text-destructive",
                  )}
                >
                  {formatMoney(me.balance)}
                </p>
              </div>
            </div>

            <Tabs defaultValue="balance" className="w-full">
              <TabsList className="grid h-auto w-full grid-cols-3">
                <TabsTrigger value="balance" className="gap-1.5 py-2">
                  <Wallet className="size-4 shrink-0" aria-hidden />
                  <span className="sm:hidden">Balance</span>
                  <span className="hidden sm:inline">Available balance</span>
                </TabsTrigger>
                <TabsTrigger value="attendance" className="gap-1.5 py-2">
                  <CalendarCheck className="size-4" aria-hidden />
                  <span>Attendance</span>
                </TabsTrigger>
                <TabsTrigger value="history" className="gap-1.5 py-2">
                  <History className="size-4" aria-hidden />
                  <span>History</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="balance" className="mt-4">
                <BalanceCard worker={me} title="Available balance" />
              </TabsContent>

              <TabsContent value="attendance" className="mt-4">
                <AttendanceCalendar workerId={me.id} showDailyList scope="me" />
              </TabsContent>

              <TabsContent value="history" className="mt-4 space-y-6">
                <section>
                  <h2 className="mb-3 text-lg font-semibold">Payments and money history</h2>
                  <TransactionList workerId={me.id} canDelete={false} showWorker={false} scope="me" />
                </section>
                <section>
                  <h2 className="mb-3 text-lg font-semibold">Work location history</h2>
                  <AssignmentList workerId={me.id} manage={false} scope="me" />
                </section>
              </TabsContent>
            </Tabs>
          </>
        ) : (
          <p className="rounded-md border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
            Your account is not linked to a worker record. Please contact your contractor.
          </p>
        )}
      </main>
    </div>
  );
}
