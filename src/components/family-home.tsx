"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useFamily, useFamilyMembers } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { familyPath, memberPath, personFullName } from "@/lib/slug";

export function FamilyHome({ familyId }: { familyId: string }) {
  const family = useFamily(familyId);
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const self = members.data?.find((member) => member.personId === me.data?.person.id);

  if (family.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading family…</p>;
  }
  if (family.isError || !family.data) {
    return <p className="text-sm text-destructive">Family could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">{family.data.name}</h2>
          {family.data.description ? (
            <p className="text-sm text-muted-foreground">{family.data.description}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`${familyPath(family.data)}/members`}>Members</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`${familyPath(family.data)}/chat`}>Chat</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`${familyPath(family.data)}/tree`}>Tree</Link>
          </Button>
          <Button asChild>
            <Link href={`${familyPath(family.data)}/identity`}>Your identity</Link>
          </Button>
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>
            {self ? `You are ${self.kinship} in this family.` : "Set your identity in this family."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {members.data?.map((member) => (
            <div key={member.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div>
                <Link href={memberPath(family.data, member.person)} className="font-medium hover:underline">
                  {member.person.displayName || personFullName(member.person)}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {member.kinship} · {member.accessRole}
                </p>
              </div>
              {member.pendingInvite ? <Badge variant="secondary">Invite pending</Badge> : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
