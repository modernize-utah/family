"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACCESS_ROLES, KINSHIPS } from "@/server/family/constants";
import { useAddMember, useFamilyMembers, useRemoveMember, useUpdateMember } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";

export function MembersPanel({ familyId }: { familyId: string }) {
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const add = useAddMember(familyId);
  const update = useUpdateMember(familyId);
  const remove = useRemoveMember(familyId);
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canEdit = self?.accessRole === "owner" || self?.accessRole === "editor";
  const [givenName, setGivenName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [email, setEmail] = useState("");
  const [kinship, setKinship] = useState("child");
  const [accessRole, setAccessRole] = useState("viewer");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await add.mutateAsync({
      givenName,
      familyName,
      email: email || undefined,
      kinship,
      accessRole,
    });
    setGivenName("");
    setFamilyName("");
    setEmail("");
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_1fr]">
      {canEdit ? (
        <Card>
          <CardHeader>
            <CardTitle>Add a member</CardTitle>
            <CardDescription>Email attaches someone already in the system, or creates a pending invite.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-3" onSubmit={onSubmit}>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="givenName">Given name</Label>
                <Input id="givenName" value={givenName} onChange={(event) => setGivenName(event.target.value)} required />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="familyName">Family name</Label>
                <Input id="familyName" value={familyName} onChange={(event) => setFamilyName(event.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="kinship">Identity</Label>
                <select
                  id="kinship"
                  className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={kinship}
                  onChange={(event) => setKinship(event.target.value)}
                >
                  {KINSHIPS.map((value) => (
                    <option key={value} value={value}>
                      {value.replace("_", " ")}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="accessRole">Access</Label>
                <select
                  id="accessRole"
                  className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={accessRole}
                  onChange={(event) => setAccessRole(event.target.value)}
                >
                  {ACCESS_ROLES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
              {add.isError ? <p className="text-sm text-destructive">{add.error.message}</p> : null}
              <Button type="submit" disabled={add.isPending}>
                Add member
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>Change identity or access for people in this family.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {members.data?.map((member) => (
            <article key={member.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <Link href={`/app/people/${member.personId}`} className="font-medium hover:underline">
                  {member.person.displayName || `${member.person.givenName} ${member.person.familyName}`.trim()}
                </Link>
                {member.pendingInvite ? <Badge variant="secondary">Invite pending</Badge> : null}
              </div>
              <p className="text-sm text-muted-foreground">
                {member.kinship} · {member.accessRole}
                {member.person.email ? ` · ${member.person.email}` : ""}
              </p>
              {canEdit ? (
                <div className="flex flex-wrap gap-2">
                  <select
                    className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                    value={member.kinship}
                    onChange={(event) => update.mutate({ personId: member.personId, kinship: event.target.value })}
                  >
                    {KINSHIPS.map((value) => (
                      <option key={value} value={value}>
                        {value.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                  {self?.accessRole === "owner" ? (
                    <select
                      className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                      value={member.accessRole}
                      onChange={(event) => update.mutate({ personId: member.personId, accessRole: event.target.value })}
                    >
                      {ACCESS_ROLES.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => remove.mutate(member.personId)}
                  >
                    Remove
                  </Button>
                </div>
              ) : null}
            </article>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
