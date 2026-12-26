"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateFieldTemplate, useFieldTemplates } from "@/hooks/use-fields";
import { VISIBILITIES } from "@/server/privacy/constants";

export function InheritedFieldsPanel({ familyId, canManage }: { familyId: string; canManage: boolean }) {
  const templates = useFieldTemplates(familyId);
  const createTemplate = useCreateFieldTemplate(familyId);
  const [label, setLabel] = useState("");
  const [visibility, setVisibility] = useState("immediate");
  const [secret, setSecret] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await createTemplate.mutateAsync({ label, visibility, secret, valueKind: "short" });
    setLabel("");
    setSecret(false);
  }

  if (!canManage) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Inherited child fields</CardTitle>
        <CardDescription>Children fill in their own values. They cannot change these rules.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {(templates.data ?? []).map((template) => (
          <p key={template.id} className="text-sm">
            {template.label} · {template.visibility}
            {template.secret ? " · secret" : ""}
          </p>
        ))}
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="templateLabel">Label</Label>
            <Input id="templateLabel" value={label} onChange={(event) => setLabel(event.target.value)} required />
          </div>
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={visibility}
            onChange={(event) => setVisibility(event.target.value)}
          >
            {VISIBILITIES.filter((item) => !(secret && item === "public")).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={secret}
              onChange={(event) => {
                setSecret(event.target.checked);
                if (event.target.checked && visibility === "public") {
                  setVisibility("private");
                }
              }}
            />
            Secret
          </label>
          {createTemplate.isError ? <p className="text-sm text-destructive">{createTemplate.error.message}</p> : null}
          <Button type="submit" disabled={createTemplate.isPending}>
            Add inherited field
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
