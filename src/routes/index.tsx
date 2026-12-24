import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, HardHat, IndianRupee, MapPin, ShieldCheck, UserCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { sessionQuery } from "@/lib/queries";

const DESCRIPTION =
  "Mark daily attendance, track wages, advances and payments, and let each worker see their own records.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Hajri — Labour attendance and payments for contractors" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Hajri — Labour attendance and payments for contractors" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const FEATURES = [
  {
    icon: CalendarCheck,
    title: "Daily attendance",
    text: "Mark each worker present, half day or absent in one tap. One record per worker per day.",
  },
  {
    icon: IndianRupee,
    title: "Wages and balances",
    text: "Wages add up from attendance. Record payments, advances, bonuses and deductions, and always see what is due.",
  },
  {
    icon: MapPin,
    title: "Sites and assignments",
    text: "Keep your work locations and who is working where, with the full history.",
  },
  {
    icon: ShieldCheck,
    title: "Private by design",
    text: "Each contractor sees only their own workers. Each worker sees only their own records, and cannot change them.",
  },
];

function Index() {
  const { data: sessionUser } = useQuery(sessionQuery());
  const signedIn = Boolean(sessionUser);
  const homeTarget = sessionUser?.role === "worker" ? "/me" : "/dashboard";

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-5">
        <span className="font-display text-2xl font-bold text-primary">Hajri</span>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {signedIn ? (
            <Button asChild variant="outline">
              <Link to={homeTarget}>
                {sessionUser?.role === "worker" ? "My records" : "Open dashboard"}
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="outline" size="sm">
                <Link to="/auth" search={{ role: "worker" }}>
                  <HardHat /> Worker login
                </Link>
              </Button>
              <Button asChild variant="default" size="sm">
                <Link to="/auth" search={{ role: "contractor" }}>
                  <UserCheck /> Contractor login
                </Link>
              </Button>
            </>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-20">
        <section className="py-12 sm:py-20">
          <p className="mb-4 inline-block rounded-full bg-highlight px-3 py-1 text-xs font-semibold tracking-wide text-highlight-foreground uppercase">
            For labour contractors
          </p>
          <h1 className="max-w-3xl text-4xl leading-tight font-bold sm:text-6xl">
            Attendance and wages for your whole crew, without the notebook.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">{DESCRIPTION}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {signedIn ? (
              <Button asChild size="lg">
                <Link to={homeTarget}>
                  {sessionUser?.role === "worker" ? "My records" : "Open dashboard"}
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild size="lg">
                  <Link to="/auth" search={{ role: "contractor" }}>
                    <UserCheck /> Contractor login
                  </Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <Link to="/auth" search={{ role: "worker" }}>
                    <HardHat /> Worker login
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link to="/auth" search={{ role: "contractor", mode: "signup" }}>
                    Create contractor account
                  </Link>
                </Button>
              </>
            )}
          </div>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border bg-card p-6">
              <Icon className="size-6 text-primary" aria-hidden />
              <h2 className="mt-3 text-lg font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
