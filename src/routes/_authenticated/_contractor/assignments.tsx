import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";

import {
  AssignmentList,
  PageHeader,
  RouteError,
  RouteNotFound,
  selectClass,
  useAction,
} from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { assignmentsQuery, locationsQuery, todayISO, workersQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_contractor/assignments")({
  head: () => ({
    meta: [
      { title: "Assignments — Hajri" },
      { name: "description", content: "Which worker is working at which location, and when." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Assignments — Hajri" },
      { property: "og:description", content: "Which worker is working at which location, and when." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(workersQuery()),
      context.queryClient.ensureQueryData(locationsQuery()),
      context.queryClient.ensureQueryData(assignmentsQuery(null)),
    ]),
  component: AssignmentsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function AssignmentsPage() {
  const { data: workers } = useSuspenseQuery(workersQuery());
  const { data: locations } = useSuspenseQuery(locationsQuery());
  const { busy, run } = useAction();
  const [workerId, setWorkerId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [start, setStart] = useState(todayISO);
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (end && end < start) return;
    const ok = await run(
      () =>
        apiRequest("/api/assignments", {
          method: "POST",
          body: {
            worker_id: workerId,
            location_id: locationId,
            start_date: start,
            end_date: end || null,
            note: note.trim() || null,
          },
        }),
      ["assignments"],
      "Assignment added",
    );
    if (ok) {
      setWorkerId("");
      setNote("");
    }
  }

  return (
    <>
      <PageHeader title="Assignments" description="Which worker is working at which location, and when." />
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="text-lg">Assign a worker</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="a-worker">Worker</Label>
              <select id="a-worker" required className={selectClass} value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
                <option value="">Choose…</option>
                {workers.filter((w) => w.is_active).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-location">Location</Label>
              <select id="a-location" required className={selectClass} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                <option value="">Choose…</option>
                {locations.filter((l) => l.is_active).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-start">From</Label>
              <Input id="a-start" required type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-end">Until (optional)</Label>
              <Input id="a-end" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label htmlFor="a-note">Note (optional)</Label>
              <Input id="a-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={busy}>
                Assign
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <AssignmentList workerId={null} manage />
    </>
  );
}
