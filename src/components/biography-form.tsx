"use client";

import { FormEvent, useState } from "react";
import { BiographyEditor } from "@/components/biography-editor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useProfile, useUpdateProfile } from "@/hooks/use-me";
import { sanitizeBioHtml } from "@/lib/sanitize-bio";

function BiographyFields({ bio }: { bio: string }) {
  const update = useUpdateProfile();
  const [value, setValue] = useState(bio);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await update.mutateAsync({ bio: sanitizeBioHtml(value) });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Biography</CardTitle>
        <CardDescription>Write a formatted biography. Visibility is controlled in Field Visibility.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="biography">Biography</Label>
            <BiographyEditor id="biography" value={value} onChange={setValue} />
          </div>
          {update.isError ? <p className="text-sm text-destructive">{update.error.message}</p> : null}
          {update.isSuccess ? <p className="text-sm text-muted-foreground">Biography saved.</p> : null}
          <Button type="submit" disabled={update.isPending}>
            Save biography
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function BiographyForm() {
  const profile = useProfile();

  if (profile.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading biography…</p>;
  }
  if (profile.isError || !profile.data) {
    return <p className="text-sm text-destructive">Biography could not be loaded.</p>;
  }

  return <BiographyFields key={profile.data.id} bio={profile.data.bio} />;
}
