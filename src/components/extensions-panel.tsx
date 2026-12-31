"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExtendedFamilyDirectory } from "@/components/extended-family-directory";
import { CONNECTION_RELATIONSHIPS, canManageFamilyMembers } from "@/server/family/constants";
import {
  useAcceptConnection,
  useDeclineConnection,
  useFamilyConnections,
  useFamilyMembers,
  useInviteConnection,
} from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";

export function ExtensionsPanel({ familyId }: { familyId: string }) {
  const me = useMe();
  const members = useFamilyMembers(familyId);
  const connections = useFamilyConnections(familyId);
  const invite = useInviteConnection(familyId);
  const accept = useAcceptConnection(familyId);
  const decline = useDeclineConnection(familyId);
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canManage = Boolean(self && canManageFamilyMembers(self));
  const [email, setEmail] = useState("");
  const [familySlug, setFamilySlug] = useState("");
  const [relationship, setRelationship] = useState("parents");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await invite.mutateAsync({
      email: email || undefined,
      familySlug: familySlug || undefined,
      relationship,
    });
    setEmail("");
    setFamilySlug("");
  }

  if (connections.isLoading || members.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading extended family…</p>;
  }
  if (connections.isError) {
    return <p className="text-sm text-destructive">Extended family could not be loaded.</p>;
  }

  const accepted = connections.data?.connections.filter((connection) => connection.status === "accepted") ?? [];
  const pending = connections.data?.connections.filter((connection) => connection.status === "pending") ?? [];
  const invites = connections.data?.invites ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-2xl font-semibold">Extended family</h2>
        <p className="text-sm text-muted-foreground">
          Keep a directory of extended family people, including emergency contacts, and attach other households for
          messaging and shared family information. You stay in your immediate family.
        </p>
      </div>
      <ExtendedFamilyDirectory familyId={familyId} />
      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Attach a family</CardTitle>
            <CardDescription>Invite by email, or connect to a family that already exists.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-3" onSubmit={onSubmit}>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="relationship">Relationship</Label>
                <select
                  id="relationship"
                  className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={relationship}
                  onChange={(event) => setRelationship(event.target.value)}
                >
                  {CONNECTION_RELATIONSHIPS.map((value) => (
                    <option key={value} value={value}>
                      {value.replace("_", " ")}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="connectionEmail">Email</Label>
                <Input
                  id="connectionEmail"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="familySlug">Family slug</Label>
                <Input
                  id="familySlug"
                  value={familySlug}
                  onChange={(event) => setFamilySlug(event.target.value)}
                />
              </div>
              {invite.isError ? <p className="text-sm text-destructive">{invite.error.message}</p> : null}
              <Button type="submit" disabled={invite.isPending || (!email && !familySlug)}>
                Send invite
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Connected families</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {accepted.length === 0 ? (
            <p className="text-sm text-muted-foreground">No extended families yet.</p>
          ) : null}
          {accepted.map((connection) => (
            <p key={connection.id} className="text-sm">
              {connection.otherFamilyName} · {connection.relationship.replace("_", " ")}
            </p>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Pending</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {pending.length === 0 && invites.length === 0 ? (
            <p className="text-sm text-muted-foreground">No pending connections.</p>
          ) : null}
          {pending.map((connection) => (
            <div key={connection.id} className="flex items-center justify-between gap-3">
              <p className="text-sm">
                {connection.otherFamilyName} · {connection.relationship.replace("_", " ")}
                {connection.incoming ? " · waiting for you" : " · waiting for them"}
              </p>
              {canManage && connection.incoming ? (
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={() => void accept.mutateAsync(connection.id)}>
                    Accept
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void decline.mutateAsync(connection.id)}
                  >
                    Decline
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
          {invites.map((inviteRow) => (
            <p key={inviteRow.id} className="text-sm">
              {inviteRow.email} · {inviteRow.relationship.replace("_", " ")} · invite pending
            </p>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
