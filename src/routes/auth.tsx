import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { HardHat, Lock, UserCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { ApiError, apiRequest, setCsrfToken } from "@/lib/api";
import { sessionQuery, type SessionUser } from "@/lib/queries";

type Mode = "signin" | "signup" | "forgot";
type ForgotStep = "email" | "otp" | "password";
type PortalRole = "contractor" | "worker";

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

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
  const [forgotStep, setForgotStep] = useState<ForgotStep>("email");
  const [otp, setOtp] = useState("");
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    if (mode !== "forgot" || (forgotStep !== "otp" && forgotStep !== "password")) return;
    if (otpSecondsLeft <= 0 && resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      setResendCooldown((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, forgotStep, otpSecondsLeft, resendCooldown]);

  function resetForgotState() {
    setForgotStep("email");
    setOtp("");
    setOtpSecondsLeft(0);
    setResendCooldown(0);
    setNewPassword("");
    setConfirmPassword("");
  }

  async function requestResetOtp(emailRaw: string) {
    const email = emailRaw.trim().toLowerCase();
    const res = await apiRequest<{
      ok: boolean;
      message?: string;
      expires_in_seconds?: number;
      resend_after_seconds?: number;
    }>("/api/auth/forgot-password", {
      method: "POST",
      body: { email },
    });
    setIdentifier(email);
    setOtp("");
    setOtpSecondsLeft(res.expires_in_seconds ?? 180);
    setResendCooldown(res.resend_after_seconds ?? 30);
    setForgotStep("otp");
    toast.success(
      res.message || "If an account exists for that email, a 6-digit OTP has been sent.",
    );
  }

  async function onForgotSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const email = identifier.trim().toLowerCase();
      if (forgotStep === "email") {
        await requestResetOtp(email);
      } else if (forgotStep === "otp") {
        if (!/^\d{6}$/.test(otp)) {
          toast.error("Please enter the 6-digit OTP sent to your email.");
          return;
        }
        await apiRequest<{ ok: boolean; expires_at?: string }>("/api/auth/verify-reset-otp", {
          method: "POST",
          body: { email, otp },
        });
        toast.success("OTP verified. Enter your new password.");
        setForgotStep("password");
      } else {
        if (newPassword.length < 8) {
          toast.error("Password must be at least 8 characters.");
          return;
        }
        if (newPassword !== confirmPassword) {
          toast.error("Passwords do not match.");
          return;
        }
        const res = await apiRequest<{ ok: boolean; message?: string }>("/api/auth/reset-password", {
          method: "POST",
          body: { email, otp, new_password: newPassword },
        });
        toast.success(res.message || "Password reset successfully. Please sign in.");
        resetForgotState();
        setPassword("");
        setMode("signin");
      }
    } catch (error) {
      if (error instanceof ApiError) {
        toast.error(error.message);
        if (
          error.code === "OTP_EXPIRED" ||
          error.code === "OTP_LOCKED" ||
          error.code === "OTP_NOT_FOUND" ||
          error.code === "OTP_USED"
        ) {
          setForgotStep("otp");
          setOtp("");
          if (error.code === "OTP_EXPIRED") setOtpSecondsLeft(0);
        }
      } else {
        toast.error("Could not reach the server. Please wait a moment and try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function onResendOtp() {
    if (resendCooldown > 0 || busy) return;
    setBusy(true);
    try {
      await requestResetOtp(identifier);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Could not resend OTP right now. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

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
                : forgotStep === "email"
                  ? "Enter your registered contractor email. Digital Hajari Card will send a 6-digit OTP valid for 3 minutes."
                  : forgotStep === "otp"
                    ? `Enter the 6-digit OTP sent to ${identifier}. It expires in 3 minutes.`
                    : "Choose a new password (at least 8 characters) for your Digital Hajari Card account."}
        </p>

        {!isWorkerPortal && mode === "forgot" ? (
          <form onSubmit={onForgotSubmit} className="mt-6 space-y-4">
            {forgotStep === "email" ? (
              <div className="space-y-1.5">
                <Label htmlFor="forgotEmail">Contractor Email</Label>
                <Input
                  id="forgotEmail"
                  required
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  placeholder="name@example.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>
            ) : forgotStep === "otp" ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="resetOtp">6-digit OTP</Label>
                  <div className="flex justify-center pt-1">
                    <InputOTP
                      id="resetOtp"
                      maxLength={6}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="one-time-code"
                      value={otp}
                      onChange={(value) => setOtp(value.replace(/\D/g, "").slice(0, 6))}
                    >
                      <InputOTPGroup>
                        <InputOTPSlot index={0} />
                        <InputOTPSlot index={1} />
                        <InputOTPSlot index={2} />
                        <InputOTPSlot index={3} />
                        <InputOTPSlot index={4} />
                        <InputOTPSlot index={5} />
                      </InputOTPGroup>
                    </InputOTP>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {otpSecondsLeft > 0 ? (
                      <>
                        Expires in{" "}
                        <span className="font-medium text-foreground">
                          {formatCountdown(otpSecondsLeft)}
                        </span>
                      </>
                    ) : (
                      <span className="font-medium text-destructive">
                        OTP expired. Please resend.
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || busy}
                    className="text-primary underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
                    onClick={() => void onResendOtp()}
                  >
                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend OTP"}
                  </button>
                </div>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  onClick={() => {
                    setForgotStep("email");
                    setOtp("");
                  }}
                >
                  Use a different email
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="newPassword">New password</Label>
                  <Input
                    id="newPassword"
                    required
                    type="password"
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">Confirm new password</Label>
                  <Input
                    id="confirmPassword"
                    required
                    type="password"
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {otpSecondsLeft > 0
                    ? `Time left to finish reset: ${formatCountdown(otpSecondsLeft)}`
                    : "Your OTP has expired. Resend a new OTP if submission fails."}
                </p>
              </>
            )}
            <Button
              type="submit"
              className="w-full"
              disabled={busy || (forgotStep === "otp" && (otp.length !== 6 || otpSecondsLeft <= 0))}
            >
              {busy
                ? "Please wait…"
                : forgotStep === "email"
                  ? "Send OTP"
                  : forgotStep === "otp"
                    ? "Verify OTP"
                    : "Reset password"}
            </Button>
          </form>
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
              onClick={() => {
                resetForgotState();
                setMode("signin");
              }}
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
                onClick={() => {
                  resetForgotState();
                  setMode("forgot");
                }}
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
