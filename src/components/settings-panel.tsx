"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { CredentialsPanel } from "@/components/credentials-panel";
import { NotesPanel } from "@/components/notes-panel";
import { PasswordSettings } from "@/components/password-settings";
import { PinSettings } from "@/components/pin-settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDefaultFamily, useFamilyMembers, useUpdateFamily } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { familyPath } from "@/lib/slug";
import { isChildMember } from "@/server/family/constants";

export function SettingsPanel() {
  const family = useDefaultFamily();
  const members = useFamilyMembers(family.data?.id ?? "");
  const me = useMe();
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const isOwner = Boolean(self && self.accessRole === "owner" && !isChildMember(self));

  return (
    <div className="flex flex-col gap-6">
      {family.isLoading ? <p className="text-sm text-muted-foreground">Loading settings…</p> : null}
      {family.data ? (
        <FamilySettingsForm
          key={family.data.id}
          familyId={family.data.id}
          name={family.data.name}
          slug={family.data.slug}
          description={family.data.description}
          canEdit={isOwner}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Family settings</CardTitle>
            <CardDescription>Create or join a family to manage its settings.</CardDescription>
          </CardHeader>
        </Card>
      )}
      <div>
        <h2 className="text-xl font-semibold">Workspace</h2>
        <p className="text-sm text-muted-foreground">
          Notes stay inside this tenant. Issue a JWT or an API key for <code>/api/v1</code>.
        </p>
      </div>
      <PasswordSettings />
      <PinSettings />
      <CredentialsPanel />
      <NotesPanel />
    </div>
  );
}

function FamilySettingsForm({
  familyId,
  name,
  slug,
  description,
  canEdit,
}: {
  familyId: string;
  name: string;
  slug: string;
  description: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const update = useUpdateFamily(familyId);
  const [nextName, setNextName] = useState(name);
  const [nextSlug, setNextSlug] = useState(slug);
  const [nextDescription, setNextDescription] = useState(description);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await update.mutateAsync({
      name: nextName,
      slug: nextSlug,
      description: nextDescription,
    });
    router.replace("/settings");
    if (result.family.slug !== slug) {
      router.refresh();
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Family settings</CardTitle>
        <CardDescription>
          {canEdit ? "Owners can update the immediate family name, slug, and description." : "Only an owner can change these family fields."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="familyName">Name</Label>
            <Input
              id="familyName"
              value={nextName}
              onChange={(event) => setNextName(event.target.value)}
              required
              disabled={!canEdit}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="familySlug">Slug</Label>
            <Input
              id="familySlug"
              value={nextSlug}
              onChange={(event) => setNextSlug(event.target.value)}
              required
              disabled={!canEdit}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="familyDescription">Description</Label>
            <Textarea
              id="familyDescription"
              value={nextDescription}
              onChange={(event) => setNextDescription(event.target.value)}
              disabled={!canEdit}
            />
          </div>
          {update.isError ? <p className="text-sm text-destructive">{update.error.message}</p> : null}
          {canEdit ? (
            <Button type="submit" disabled={update.isPending}>
              Save family
            </Button>
          ) : null}
        </form>
        <p className="mt-3 text-xs text-muted-foreground">Family URL: {familyPath({ id: familyId, slug })}</p>
      </CardContent>
    </Card>
  );
}
