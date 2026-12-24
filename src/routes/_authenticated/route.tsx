import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { RouteError } from "@/components/labour/shared";
import { sessionQuery, type AppRole } from "@/lib/queries";

export type { AppRole };

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ context }) => {
    const user = await context.queryClient.ensureQueryData(sessionQuery());
    if (!user) throw redirect({ to: "/auth" });
    return {
      user: { id: user.id, email: user.email },
      role: user.role,
    };
  },
  component: () => <Outlet />,
  errorComponent: RouteError,
});
