"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useFamilies } from "@/hooks/use-families";
import { familyPath } from "@/lib/slug";

export function FamiliesPanel() {
  const families = useFamilies();
  const family = families.data?.[0] ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-2xl font-semibold">Immediate family</h2>
        <p className="text-sm text-muted-foreground">
          You belong to one household. Attach other families as extensions for messaging.
        </p>
      </div>
      {families.isLoading ? <p className="text-sm text-muted-foreground">Loading family…</p> : null}
      {families.isError ? <p className="text-sm text-destructive">Family could not be loaded.</p> : null}
      {!families.isLoading && !family ? (
        <Card>
          <CardHeader>
            <CardTitle>No immediate family yet</CardTitle>
            <CardDescription>Create your household, then add partners and children.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/families/new">Create immediate family</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {family ? (
        <Card>
          <CardHeader>
            <CardTitle>{family.name}</CardTitle>
            {family.description ? <CardDescription>{family.description}</CardDescription> : null}
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={familyPath(family)}>Open</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`${familyPath(family)}/extensions`}>Extended family</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
