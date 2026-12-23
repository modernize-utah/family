"use client";

import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CHILD_KINSHIPS, PARENT_KINSHIPS } from "@/server/family/constants";
import { useFamilyTree } from "@/hooks/use-families";
import { familyPath } from "@/lib/slug";

export function FamilyTree({ familyId }: { familyId: string }) {
  const tree = useFamilyTree(familyId);

  if (tree.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading tree…</p>;
  }
  if (tree.isError || !tree.data) {
    return <p className="text-sm text-destructive">Tree could not be loaded.</p>;
  }

  const parents = tree.data.members.filter((member) => PARENT_KINSHIPS.has(member.kinship));
  const children = tree.data.members.filter((member) => CHILD_KINSHIPS.has(member.kinship));
  const others = tree.data.members.filter(
    (member) => !PARENT_KINSHIPS.has(member.kinship) && !CHILD_KINSHIPS.has(member.kinship),
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{tree.data.family.name} tree</h1>
        <p className="text-sm text-muted-foreground">
          A child in this family can be a parent in another family.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Parents</CardTitle>
            <CardDescription>Open a parent to see the family where they are a child.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {parents.map((member) => (
              <Link key={member.id} href={`/people/${member.personId}`} className="hover:underline">
                {member.person.displayName || member.person.givenName} · {member.kinship}
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Children</CardTitle>
            <CardDescription>Open a child to see a family they parent.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {children.map((member) => (
              <Link key={member.id} href={`/people/${member.personId}`} className="hover:underline">
                {member.person.displayName || member.person.givenName} · {member.kinship}
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Others</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {others.map((member) => (
              <Link key={member.id} href={`/people/${member.personId}`} className="hover:underline">
                {member.person.displayName || member.person.givenName} · {member.kinship}
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Linked families</CardTitle>
          <CardDescription>Families that share a person with this household.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {tree.data.linkedFamilies.length === 0 ? (
            <p className="text-sm text-muted-foreground">No linked families yet.</p>
          ) : null}
          {tree.data.linkedFamilies.map((family) => (
            <Link key={family.id} href={familyPath(family)} className="hover:underline">
              {family.name}
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
