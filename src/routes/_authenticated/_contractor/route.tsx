import { Suspense } from "react";
import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  CalendarCheck,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  MapPin,
  Route as RouteIcon,
  Users,
} from "lucide-react";

import { RouteError, useSignOut } from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import { contractorQuery } from "@/lib/queries";

// Screen guard only. The database rules are what actually keep workers read-only.
export const Route = createFileRoute("/_authenticated/_contractor")({
  beforeLoad: ({ context }) => {
    if (context.role !== "contractor") throw redirect({ to: "/me" });
  },
  component: ContractorShell,
  errorComponent: RouteError,
});

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/workers", label: "Workers", icon: Users },
  { to: "/attendance", label: "Attendance", icon: CalendarCheck },
  { to: "/transactions", label: "Money", icon: IndianRupee },
  { to: "/locations", label: "Locations", icon: MapPin },
  { to: "/assignments", label: "Assignments", icon: RouteIcon },
  { to: "/reports", label: "Reports", icon: BarChart3 },
] as const;

function ContractorShell() {
  const signOut = useSignOut("contractor");
  const { data: contractor } = useQuery(contractorQuery());

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="border-b bg-card lg:sticky lg:top-0 lg:h-screen lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:block lg:px-5 lg:py-6">
          <div className="min-w-0">
            <span className="font-display text-2xl font-bold text-primary">Hajri</span>
            <p className="truncate text-xs text-muted-foreground">{contractor?.business_name ?? " "}</p>
          </div>
          <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => void signOut()}>
            <LogOut /> Sign out
          </Button>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:px-3">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <div className="hidden px-3 pt-4 lg:block">
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => void signOut()}>
            <LogOut /> Sign out
          </Button>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
