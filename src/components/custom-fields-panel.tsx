"use client";

import { useState } from "react";
import { AddCustomFieldDialog } from "@/components/add-custom-field-dialog";
import { CustomFieldValueInput } from "@/components/custom-field-value";
import { SecretFieldValue } from "@/components/secret-reveal";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { VisibilitySelect } from "@/components/visibility-select";
import { useDeleteField, useOwnFields, useUpdateField } from "@/hooks/use-fields";
import { useFamilies } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { VALUE_KIND_LABELS, isValueKind } from "@/server/privacy/constants";

function FieldValueEditor({
  fieldId,
  value,
  valueKind,
  onSave,
}: {
  fieldId: string;
  value: string | null;
  valueKind: string;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value ?? "");
  return (
    <CustomFieldValueInput
      id={`field-value-${fieldId}`}
      value={draft}
      valueKind={valueKind}
      onChange={setDraft}
      onCommit={onSave}
    />
  );
}

export function CustomFieldsPanel() {
  const fields = useOwnFields();
  const families = useFamilies();
  const me = useMe();
  const updateField = useUpdateField();
  const deleteField = useDeleteField();
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | null>(null);
  const canCopyToFamily = Boolean((families.data?.length ?? 0) > 0 && !me.data?.person.username);

  async function confirmDelete() {
    if (!pendingDelete) {
      return;
    }
    try {
      await deleteField.mutateAsync(pendingDelete.id);
      setPendingDelete(null);
    } catch {
      return;
    }
  }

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
                {isValueKind(field.valueKind) ? VALUE_KIND_LABELS[field.valueKind] : "Short text"}
                {" · "}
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
            ) : (
              <FieldValueEditor
                key={`${field.id}-${field.value ?? ""}`}
                fieldId={field.id}
                value={field.value}
                valueKind={field.valueKind}
                onSave={(value) => updateField.mutate({ id: field.id, value })}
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
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPendingDelete({ id: field.id, label: field.label })}
                >
                  Delete
                </Button>
              </div>
            ) : null}
          </div>
        ))}
      </CardContent>
      <AddCustomFieldDialog open={adding} onOpenChange={setAdding} canCopyToFamily={canCopyToFamily} />
      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleteField.isPending) {
            setPendingDelete(null);
            deleteField.reset();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete custom field?</DialogTitle>
            <DialogDescription>
              {pendingDelete
                ? `This removes “${pendingDelete.label}” from your profile. This cannot be undone.`
                : "This removes the field from your profile. This cannot be undone."}
            </DialogDescription>
          </DialogHeader>
          {deleteField.isError ? <p className="text-sm text-destructive">{deleteField.error.message}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={deleteField.isPending} onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={deleteField.isPending} onClick={() => void confirmDelete()}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
