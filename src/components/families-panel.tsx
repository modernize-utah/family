"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useFamilies, useSetDefaultFamily } from "@/hooks/use-families";
import { familyPath } from "@/lib/slug";

export function FamiliesPanel() {
  const families = useFamilies();
  const setDefault = useSetDefaultFamily();
  const router = useRouter();

  async function openFamily(familyId: string, slug: string) {
    const result = await setDefault.mutateAsync(familyId);
    router.push(familyPath({ id: familyId, slug: result.family.slug || slug }));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Families</h2>
          <p className="text-sm text-muted-foreground">Open a family to make it your default.</p>
        </div>
        <Button asChild>
          <Link href="/families/new">Create family</Link>
        </Button>
      </div>
      {families.isLoading ? <p className="text-sm text-muted-foreground">Loading families…</p> : null}
      {families.isError ? <p className="text-sm text-destructive">Families could not be loaded.</p> : null}
      {setDefault.isError ? <p className="text-sm text-destructive">{setDefault.error.message}</p> : null}
      {families.data?.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No families yet</CardTitle>
            <CardDescription>Create a family, then add members and set each person’s identity.</CardDescription>
          </CardHeader>
        </Card>
      ) : null}
      <div className="grid gap-3">
        {families.data?.map((family) => (
          <Card key={family.id}>
            <CardHeader>
              <CardTitle>
                {family.name}
                {family.default ? <span className="ml-2 text-sm font-normal text-muted-foreground">Default</span> : null}
              </CardTitle>
              {family.description ? <CardDescription>{family.description}</CardDescription> : null}
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={setDefault.isPending}
                onClick={() => void openFamily(family.id, family.slug)}
              >
                Open
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
