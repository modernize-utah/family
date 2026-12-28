"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { HOUSEHOLD_KINSHIPS, isChildMember } from "@/server/family/constants";
import { useFamilyMembers, useUpdateMember } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";

export function IdentityForm({ familyId, stayOnPage = false }: { familyId: string; stayOnPage?: boolean }) {
  const router = useRouter();
  const me = useMe();
  const members = useFamilyMembers(familyId);
  const update = useUpdateMember(familyId);
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const locked = Boolean(self && isChildMember(self));
  const [kinship, setKinship] = useState(self?.kinship ?? "other");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!me.data?.person.id) {
      return;
    }
    await update.mutateAsync({ personId: me.data.person.id, kinship });
    if (!stayOnPage) {
      router.push(`/families/${familyId}/members`);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Who are you in this family?</CardTitle>
        <CardDescription>Immediate family identities are partner or child.</CardDescription>
      </CardHeader>
      <CardContent>
        {locked ? (
          <p className="text-sm text-muted-foreground">
            Your identity in this family is {self?.kinship.replace("_", " ")}. Children cannot change family identity.
          </p>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={onSubmit}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="kinship">Identity</Label>
              <select
                id="kinship"
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                value={kinship}
                onChange={(event) => setKinship(event.target.value)}
              >
                {HOUSEHOLD_KINSHIPS.map((value) => (
                  <option key={value} value={value}>
                    {value.replace("_", " ")}
                  </option>
                ))}
              </select>
            </div>
            {update.isError ? <p className="text-sm text-destructive">{update.error.message}</p> : null}
            <Button type="submit" disabled={update.isPending || !me.data}>
              Save identity
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
