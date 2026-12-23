"use client";

import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePerson } from "@/hooks/use-families";

export function PersonCard({ personId }: { personId: string }) {
  const person = usePerson(personId);

  if (person.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading person…</p>;
  }
  if (person.isError || !person.data) {
    return <p className="text-sm text-destructive">Person could not be loaded.</p>;
  }

  const { person: record, families, relationships } = person.data;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">
          {record.displayName || `${record.givenName} ${record.familyName}`.trim()}
        </h1>
        <p className="text-sm text-muted-foreground">
          {record.userId ? "Claimed account" : "No account yet"}
          {record.email ? ` · ${record.email}` : ""}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Families</CardTitle>
          <CardDescription>This person can be a child in one family and a parent in another.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {families.map((family) => (
            <Link key={family.id} href={`/app/families/${family.id}`} className="hover:underline">
              {family.name}
            </Link>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Relationships</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {relationships.length === 0 ? (
            <p className="text-sm text-muted-foreground">No relationships recorded yet.</p>
          ) : null}
          {relationships.map((relationship) => (
            <p key={relationship.id} className="text-sm">
              {relationship.type.replace("_", " ")} · {relationship.subtype}
            </p>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
