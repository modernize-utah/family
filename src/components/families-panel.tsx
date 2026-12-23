"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useFamilies } from "@/hooks/use-families";
import { familyPath } from "@/lib/slug";

export function FamiliesPanel() {
  const families = useFamilies();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Families</h1>
          <p className="text-sm text-muted-foreground">You can belong to more than one family.</p>
        </div>
        <Button asChild>
          <Link href="/families/new">Create family</Link>
        </Button>
      </div>
      {families.isLoading ? <p className="text-sm text-muted-foreground">Loading families…</p> : null}
      {families.isError ? <p className="text-sm text-destructive">Families could not be loaded.</p> : null}
      {families.data?.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No families yet</CardTitle>
            <CardDescription>Create a family, then add members and set each person’s identity.</CardDescription>
          </CardHeader>
        </Card>
      ) : null}
      <div className="grid gap-3">
        {families.data?.map((family) => (
          <Card key={family.id}>
            <CardHeader>
              <CardTitle>
                <Link href={familyPath(family)} className="hover:underline">
                  {family.name}
                </Link>
              </CardTitle>
              {family.description ? <CardDescription>{family.description}</CardDescription> : null}
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" size="sm">
                <Link href={familyPath(family)}>Open</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
