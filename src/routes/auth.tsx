import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { HardHat, Lock, UserCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiRequest, setCsrfToken } from "@/lib/api";
import { sessionQuery, type SessionUser } from "@/lib/queries";

type Mode = "signin" | "signup" | "forgot";
type PortalRole = "contractor" | "worker";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { mode?: "signup"; role?: PortalRole } => {
    const role: PortalRole | undefined =
      s["role"] === "worker" ? "worker" : s["role"] === "contractor" ? "contractor" : undefined;
    const mode = s["mode"] === "signup" && role !== "worker" ? "signup" : undefined;
    return { ...(role ? { role } : {}), ...(mode ? { mode } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Sign in — Hajri" },
      { name: "description", content: "Sign in to Hajri as a contractor or a worker." },
      { property: "og:title", content: "Sign in — Hajri" },
      { property: "og:description", content: "Sign in to Hajri as a contractor or a worker." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const portalRole: PortalRole = search.role === "worker" ? "worker" : "contractor";
  const isWorkerPortal = portalRole === "worker";
  const [mode, setMode] = useState<Mode>(isWorkerPortal ? "signin" : (search.mode ?? "signin"));
  const [busy, setBusy] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");

  useEffect(() => {
    if (isWorkerPortal) setMode("signin");
    else if (search.mode === "signup") setMode("signup");
  }, [isWorkerPortal, search.mode]);

  useEffect(() => {
    void queryClient
      .fetchQuery(sessionQuery())
      .then((user) => {
        if (user) {
          void navigate({ to: user.role === "worker" ? "/me" : "/dashboard", replace: true });
        }
      })
      .catch(() => {
        // Ignore transient cold-start check failures on the login screen.
      });
  }, [navigate, queryClient]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      if (isWorkerPortal) {
        const res = await apiRequest<{ user: SessionUser; csrfToken?: string }>(
          "/api/auth/worker/login",
          {
            method: "POST",
            body: { username: identifier.trim().toLowerCase(), password },
          },
        );
        if (res.csrfToken) setCsrfToken(res.csrfToken);
        queryClient.setQueryData(["session"], res.user);
        await navigate({ to: "/me" });
      } else if (mode === "signin") {
        const res = await apiRequest<{ user: SessionUser; csrfToken?: string }>(
          "/api/auth/contractor/login",
          {
            method: "POST",
            body: { email: identifier.trim().toLowerCase(), password },
          },
        );
        if (res.csrfToken) setCsrfToken(res.csrfToken);
        queryClient.setQueryData(["session"], res.user);
        await navigate({ to: "/dashboard" });
      } else if (mode === "signup") {
        const res = await apiRequest<{ user: SessionUser; csrfToken?: string }>(
          "/api/auth/register",
          {
            method: "POST",
            body: {
              email: identifier.trim().toLowerCase(),
              password,
              full_name: fullName.trim(),
              business_name: businessName.trim(),
            },
          },
        );
        if (res.csrfToken) setCsrfToken(res.csrfToken);
        queryClient.setQueryData(["session"], res.user);
        toast.success("Account created");
        await navigate({ to: "/dashboard" });
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Could not reach the server. Please wait a moment and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const title = isWorkerPortal
    ? "Worker login"
    : mode === "signin"
      ? "Contractor login"
      : mode === "signup"
        ? "Create contractor account"
        : "Password reset";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="font-display text-2xl font-bold text-primary">
          Hajri
        </Link>
        <div className="mt-6 flex items-center gap-2">
          {isWorkerPortal ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              <HardHat className="size-3" aria-hidden /> Worker portal ·{" "}
              <Lock className="size-3" aria-hidden /> Read only
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-highlight px-2.5 py-0.5 text-xs font-medium text-highlight-foreground">
              <UserCheck className="size-3" aria-hidden /> Contractor portal
            </span>
          )}
        </div>
        <h1 className="mt-3 text-2xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isWorkerPortal
            ? "Use the username and password given by your contractor to view your attendance, balance and history."
            : mode === "signin"
              ? "Sign in with your contractor email to manage workers, attendance and payments."
              : mode === "signup"
                ? "For contractors only. Worker logins are created by their contractor."
                : "Email password reset requires an email provider (SMTP/Resend). Once signed in, contractors can change their password via the API."}
        </p>

        {!isWorkerPortal && mode === "forgot" ? (
          <div className="mt-6 rounded-md border bg-accent p-4 text-sm text-accent-foreground">
            Self-service password reset emails are not enabled on this deployment yet. Contact your
            administrator to reset a contractor account password.
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            {!isWorkerPortal && mode === "signup" ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="fullName">Your name</Label>
                  <Input
                    id="fullName"
                    required
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="businessName">Business name</Label>
                  <Input
                    id="businessName"
                    required
                    maxLength={120}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                  />
                </div>
              </>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="identifier">{isWorkerPortal ? "Username" : "Email"}</Label>
              <Input
                id="identifier"
                required
                type={isWorkerPortal ? "text" : "email"}
                autoComplete="username"
                autoCapitalize="none"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                required
                type="password"
                minLength={!isWorkerPortal && mode === "signup" ? 8 : undefined}
                autoComplete={!isWorkerPortal && mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Please wait…" : title}
            </Button>
          </form>
        )}

        <div className="mt-6 flex flex-col items-start gap-2 text-sm">
          {isWorkerPortal ? (
            <>
              <p className="text-xs text-muted-foreground">
                Don&apos;t have a login or forgot your password? Ask your contractor.
              </p>
              <Link
                to="/auth"
                search={{ role: "contractor" }}
                className="text-primary underline-offset-4 hover:underline"
              >
                Switch to contractor login
              </Link>
            </>
          ) : mode !== "signin" ? (
            <button
              type="button"
              className="text-primary underline-offset-4 hover:underline"
              onClick={() => setMode("signin")}
            >
              Back to contractor login
            </button>
          ) : (
            <>
              <button
                type="button"
                className="text-primary underline-offset-4 hover:underline"
                onClick={() => setMode("signup")}
              >
                New contractor? Create an account
              </button>
              <button
                type="button"
                className="text-primary underline-offset-4 hover:underline"
                onClick={() => setMode("forgot")}
              >
                Forgot password?
              </button>
              <Link
                to="/auth"
                search={{ role: "worker" }}
                className="text-primary underline-offset-4 hover:underline"
              >
                Are you a worker? Use worker login
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
