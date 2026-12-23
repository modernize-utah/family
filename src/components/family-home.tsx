"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFamily, useFamilyMembers, useUpdateFamily } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { familyPath, memberPath, personFullName } from "@/lib/slug";

export function FamilyHome({ familyId }: { familyId: string }) {
  const family = useFamily(familyId);
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canEdit = self?.accessRole === "owner" || self?.accessRole === "editor";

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
          <h1 className="text-2xl font-semibold">{family.data.name}</h1>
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
      {canEdit ? <FamilySlugForm familyId={family.data.id} name={family.data.name} slug={family.data.slug} /> : null}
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

function FamilySlugForm({ familyId, name, slug }: { familyId: string; name: string; slug: string }) {
  const router = useRouter();
  const update = useUpdateFamily(familyId);
  const [nextSlug, setNextSlug] = useState(slug);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await update.mutateAsync({ slug: nextSlug });
    router.replace(familyPath(result.family));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Family URL</CardTitle>
        <CardDescription>The slug defaults to kebab-case of {name} and can be edited.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={onSubmit}>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label htmlFor="familySlug">Slug</Label>
            <Input id="familySlug" value={nextSlug} onChange={(event) => setNextSlug(event.target.value)} required />
          </div>
          <Button type="submit" disabled={update.isPending}>
            Save slug
          </Button>
        </form>
        {update.isError ? <p className="mt-2 text-sm text-destructive">{update.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}
