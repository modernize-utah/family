"use client";

import { useState } from "react";
import { AddCustomFieldDialog } from "@/components/add-custom-field-dialog";
import { SecretFieldValue } from "@/components/secret-reveal";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { VisibilitySelect } from "@/components/visibility-select";
import { useDeleteField, useOwnFields, useUpdateField } from "@/hooks/use-fields";
import { useFamilies } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";

export function CustomFieldsPanel() {
  const fields = useOwnFields();
  const families = useFamilies();
  const me = useMe();
  const updateField = useUpdateField();
  const deleteField = useDeleteField();
  const [adding, setAdding] = useState(false);
  const canCopyToFamily = Boolean((families.data?.length ?? 0) > 0 && !me.data?.person.username);

  if (fields.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading custom fields…</p>;
  }
  if (fields.isError || !fields.data) {
    return <p className="text-sm text-destructive">Custom fields could not be loaded.</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Custom Fields</CardTitle>
        <CardDescription>
          Public fields appear on your public profile at <code>/p/{fields.data.person.slug}</code>. Secret fields stay
          hidden until you unlock them.
        </CardDescription>
        <CardAction>
          <Button type="button" onClick={() => setAdding(true)}>
            Add
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {fields.data.customFields.length === 0 ? (
          <p className="text-sm text-muted-foreground">No custom fields yet.</p>
        ) : null}
        {fields.data.customFields.map((field) => (
          <div key={field.id} className="flex flex-col gap-2 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{field.label}</p>
              <p className="text-xs text-muted-foreground">
                {field.visibility}
                {field.secret ? " · secret" : ""}
                {field.inherited ? " · inherited" : ""}
              </p>
            </div>
            {field.secret ? (
              <SecretFieldValue
                fieldId={field.id}
                label={field.label}
                value={field.value}
                valueKind={field.valueKind}
                unlocked={fields.data.unlocked}
                editable
                onSave={(value) => updateField.mutate({ id: field.id, value })}
              />
            ) : field.valueKind === "long" ? (
              <Textarea
                defaultValue={field.value ?? ""}
                onBlur={(event) => updateField.mutate({ id: field.id, value: event.target.value })}
              />
            ) : (
              <Input
                defaultValue={field.value ?? ""}
                onBlur={(event) => updateField.mutate({ id: field.id, value: event.target.value })}
              />
            )}
            {!field.inherited ? (
              <div className="flex flex-wrap items-center gap-2">
                <VisibilitySelect
                  id={`field-vis-${field.id}`}
                  value={field.visibility}
                  secret={field.secret}
                  onChange={(next) => updateField.mutate({ id: field.id, visibility: next })}
                />
                <Button type="button" variant="outline" onClick={() => deleteField.mutate(field.id)}>
                  Delete
                </Button>
              </div>
            ) : null}
          </div>
        ))}
      </CardContent>
      <AddCustomFieldDialog open={adding} onOpenChange={setAdding} canCopyToFamily={canCopyToFamily} />
    </Card>
  );
}
