"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { VisibilitySelect } from "@/components/visibility-select";
import { BUILTIN_FIELD_KEYS, type BuiltinFieldKey } from "@/server/privacy/constants";
import { useOwnFields, useSaveVisibility } from "@/hooks/use-fields";

const BUILTIN_LABELS: Record<BuiltinFieldKey, string> = {
  givenName: "Given name",
  middleName: "Middle name",
  familyName: "Family name",
  suffix: "Suffix",
  maidenName: "Maiden name",
  preferredName: "Preferred name",
  displayName: "Display name",
  bio: "Biography",
  birthDate: "Birth date",
  sex: "Gender",
  phone: "Phone",
  altEmail: "Alternate email",
  email: "Email",
  image: "Photo",
  username: "Username",
  families: "Families",
  relationships: "Relationships",
};

export function FieldVisibilityPanel() {
  const fields = useOwnFields();
  const saveVisibility = useSaveVisibility();

  if (fields.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading field visibility…</p>;
  }
  if (fields.isError || !fields.data) {
    return <p className="text-sm text-destructive">Field visibility could not be loaded.</p>;
  }

  const visibilities = fields.data.visibilities;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Field Visibility</CardTitle>
        <CardDescription>Choose who can see each built-in profile field. Display name stays public by default.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {visibilities
          ? BUILTIN_FIELD_KEYS.map((key) => (
              <div key={key} className="flex items-center justify-between gap-3">
                <Label htmlFor={`vis-${key}`}>{BUILTIN_LABELS[key]}</Label>
                <VisibilitySelect
                  id={`vis-${key}`}
                  value={visibilities[key]}
                  onChange={(next) => saveVisibility.mutate({ [key]: next })}
                />
              </div>
            ))
          : null}
      </CardContent>
    </Card>
  );
}
