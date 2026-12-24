import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";

import {
  ConfirmButton,
  EmptyState,
  PageHeader,
  RouteError,
  RouteNotFound,
  useAction,
} from "@/components/labour/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiRequest } from "@/lib/api";
import { locationsQuery, type Location } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_contractor/locations")({
  head: () => ({
    meta: [
      { title: "Locations — Hajri" },
      { name: "description", content: "The sites where your workers work." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Locations — Hajri" },
      { property: "og:description", content: "The sites where your workers work." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(locationsQuery()),
  component: LocationsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function LocationsPage() {
  const { data: locations } = useSuspenseQuery(locationsQuery());
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<Location | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");

  function startEdit(location: Location | null) {
    setEditing(location);
    setName(location?.name ?? "");
    setAddress(location?.address ?? "");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const values = { name: name.trim(), address: address.trim() || null };
    const ok = await run(
      () =>
        editing
          ? apiRequest(`/api/locations/${editing.id}`, { method: "PATCH", body: values })
          : apiRequest("/api/locations", { method: "POST", body: values }),
      ["locations"],
      editing ? "Location saved" : "Location added",
    );
    if (ok) startEdit(null);
  }

  return (
    <>
      <PageHeader title="Locations" description="The sites where your workers work." />
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="text-lg">{editing ? `Edit ${editing.name}` : "Add a location"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="l-name">Name</Label>
              <Input id="l-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="l-address">Address (optional)</Label>
              <Input id="l-address" maxLength={250} value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                {editing ? "Save" : "Add location"}
              </Button>
              {editing ? (
                <Button type="button" variant="outline" onClick={() => startEdit(null)}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>
      {locations.length === 0 ? (
        <EmptyState>No locations yet.</EmptyState>
      ) : (
        <ul className="divide-y rounded-md border bg-card">
          {locations.map((l) => (
            <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{l.name}</p>
                <p className="truncate text-xs text-muted-foreground">{l.address ?? "No address"}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Switch
                  aria-label={`${l.name} is active`}
                  checked={l.is_active}
                  disabled={busy}
                  onCheckedChange={(v) =>
                    void run(
                      () =>
                        apiRequest(`/api/locations/${l.id}`, {
                          method: "PATCH",
                          body: { is_active: v },
                        }),
                      ["locations"],
                    )
                  }
                />
                <Button variant="ghost" size="icon" aria-label={`Edit ${l.name}`} onClick={() => startEdit(l)}>
                  <Pencil />
                </Button>
                <ConfirmButton
                  title={`Delete ${l.name}?`}
                  description="Its work assignments are removed too. Attendance records stay, without a location. To keep the history, switch it off instead."
                  onConfirm={() =>
                    void run(
                      () => apiRequest(`/api/locations/${l.id}`, { method: "DELETE" }),
                      ["locations", "assignments", "attendance"],
                      "Location deleted",
                    )
                  }
                >
                  <Button variant="ghost" size="icon" aria-label={`Delete ${l.name}`}>
                    <Trash2 />
                  </Button>
                </ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
