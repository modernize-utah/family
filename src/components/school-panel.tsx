"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCanvasIntegration, useSchoolItems, useSyncSchool } from "@/hooks/use-canvas";
import { useDefaultFamily } from "@/hooks/use-families";
import { schoolBucket } from "@/server/canvas/planner-map";
import type { VisibleSchoolItem } from "@/server/canvas/types";

function ItemList({ items }: { items: VisibleSchoolItem[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing in this group.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {items.map((item) => (
        <div key={item.id} className="rounded-md border p-3">
          <p className="font-medium">{item.title}</p>
          <p className="text-sm text-muted-foreground">
            {item.ownerName}
            {item.courseName ? ` · ${item.courseName}` : ""}
            {item.dueAt ? ` · ${new Date(item.dueAt).toLocaleString()}` : ""}
            {item.missing ? " · Missing" : ""}
            {item.late ? " · Late" : ""}
            {item.submitted ? " · Submitted" : ""}
          </p>
          {item.htmlUrl ? (
            <a href={item.htmlUrl} className="text-sm text-primary underline-offset-4 hover:underline" target="_blank" rel="noreferrer">
              Open in Canvas
            </a>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function SchoolPanel() {
  const family = useDefaultFamily();
  const familyId = family.data?.id ?? "";
  const school = useSchoolItems(familyId);
  const canvas = useCanvasIntegration();
  const sync = useSyncSchool(familyId);
  const [personId, setPersonId] = useState<string | "all">("all");

  const filtered = useMemo(() => {
    const items = school.data?.items ?? [];
    return personId === "all" ? items : items.filter((item) => item.personId === personId);
  }, [personId, school.data?.items]);

  const missing = filtered.filter((item) => schoolBucket(item) === "missing");
  const today = filtered.filter((item) => schoolBucket(item) === "today");
  const upcoming = filtered.filter((item) => schoolBucket(item) === "upcoming" && !item.complete);

  if (family.isLoading || school.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading school work…</p>;
  }
  if (school.isError || !school.data) {
    return <p className="text-sm text-destructive">School work could not be loaded.</p>;
  }

  const connected = canvas.data?.connected || canvas.data?.calendarConnected || school.data.people.some((person) => person.connected);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">School</h1>
          <p className="text-sm text-muted-foreground">Due and upcoming Canvas work for you and, if you are a parent, your children.</p>
        </div>
        {connected ? (
          <Button type="button" variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()}>
            Sync now
          </Button>
        ) : null}
      </div>
      {!connected ? (
        <p className="text-sm text-muted-foreground">
          Connect Canvas in <Link href="/settings/integrations" className="text-primary underline-offset-4 hover:underline">Settings</Link> to
          see due work.
        </p>
      ) : null}
      {school.data.people.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={personId === "all" ? "secondary" : "outline"} onClick={() => setPersonId("all")}>
            Everyone
          </Button>
          {school.data.people.map((person) => (
            <Button
              key={person.personId}
              type="button"
              size="sm"
              variant={personId === person.personId ? "secondary" : "outline"}
              onClick={() => setPersonId(person.personId)}
            >
              {person.name}
            </Button>
          ))}
        </div>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Missing or overdue</CardTitle>
        </CardHeader>
        <CardContent>
          <ItemList items={missing} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Due today</CardTitle>
        </CardHeader>
        <CardContent>
          <ItemList items={today} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Upcoming</CardTitle>
        </CardHeader>
        <CardContent>
          <ItemList items={upcoming} />
        </CardContent>
      </Card>
    </div>
  );
}
