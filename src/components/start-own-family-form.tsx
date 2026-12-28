"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStartOwnFamily } from "@/hooks/use-families";
import { familyPath } from "@/lib/slug";

export function StartOwnFamilyForm() {
  const router = useRouter();
  const start = useStartOwnFamily();
  const [name, setName] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await start.mutateAsync({ name });
    router.push(`${familyPath(result.family)}/settings`);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Start your own family</CardTitle>
        <CardDescription>
          Leave this household and create your immediate family. This household will attach as your parents.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ownFamilyName">Family name</Label>
            <Input id="ownFamilyName" value={name} onChange={(event) => setName(event.target.value)} required />
          </div>
          {start.isError ? <p className="text-sm text-destructive">{start.error.message}</p> : null}
          <Button type="submit" disabled={start.isPending}>
            Start family
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
