"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCreateFamily } from "@/hooks/use-families";
import { familyPath, slugFromName } from "@/lib/slug";

export function CreateFamilyForm() {
  const router = useRouter();
  const create = useCreateFamily();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState("");
  const previewSlug = slugTouched ? slug : slugFromName(name, "");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await create.mutateAsync({ name, description, slug: previewSlug || undefined });
    router.push(`${familyPath(result.family)}/settings`);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your immediate family</CardTitle>
        <CardDescription>Name your household. You can attach other families later as extensions.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="slug">Slug</Label>
            <Input
              id="slug"
              value={previewSlug}
              onChange={(event) => {
                setSlugTouched(true);
                setSlug(event.target.value);
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" value={description} onChange={(event) => setDescription(event.target.value)} />
          </div>
          {create.isError ? <p className="text-sm text-destructive">{create.error.message}</p> : null}
          <Button type="submit" disabled={create.isPending}>
            Create immediate family
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
