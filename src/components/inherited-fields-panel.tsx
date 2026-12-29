"use client";

import { useState } from "react";
import { AddInheritedFieldDialog } from "@/components/add-inherited-field-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { VisibilitySelect } from "@/components/visibility-select";
import { useDeleteFieldTemplate, useFieldTemplates, useUpdateFieldTemplate } from "@/hooks/use-fields";
import { useFamilyMembers } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { canManageFamilyMembers, PARENT_KINSHIPS } from "@/server/family/constants";
import { VALUE_KIND_LABELS, isValueKind } from "@/server/privacy/constants";

export function InheritedFieldsPanel({ familyId }: { familyId: string }) {
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canManage = Boolean(self && canManageFamilyMembers(self) && PARENT_KINSHIPS.has(self.kinship));
  const templates = useFieldTemplates(familyId, canManage);
  const updateTemplate = useUpdateFieldTemplate(familyId);
  const deleteTemplate = useDeleteFieldTemplate(familyId);
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | null>(null);

  async function confirmDelete() {
    if (!pendingDelete) {
      return;
    }
    try {
      await deleteTemplate.mutateAsync(pendingDelete.id);
      setPendingDelete(null);
    } catch {
      return;
    }
  }

  if (members.isLoading || me.isLoading || (canManage && templates.isLoading)) {
    return <p className="text-sm text-muted-foreground">Loading inherited child fields…</p>;
  }
  if (!canManage) {
    return <p className="text-sm text-muted-foreground">Only a parent owner or editor can manage inherited child fields.</p>;
  }
  if (templates.isError || !templates.data) {
    return <p className="text-sm text-destructive">Inherited child fields could not be loaded.</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Inherited Child Fields</CardTitle>
        <CardDescription>Children fill in their own values. They cannot change these rules.</CardDescription>
        <CardAction>
          <Button type="button" onClick={() => setAdding(true)}>
            Add
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {templates.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No inherited child fields yet.</p>
        ) : null}
        {templates.data.map((template) => (
          <div key={template.id} className="flex flex-col gap-2 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{template.label}</p>
              <p className="text-xs text-muted-foreground">
                {template.valueKind && isValueKind(template.valueKind) ? VALUE_KIND_LABELS[template.valueKind] : "Short text"}
                {" · "}
                {template.visibility}
                {template.secret ? " · secret" : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <VisibilitySelect
                id={`template-vis-${template.id}`}
                value={template.visibility}
                secret={template.secret}
                onChange={(next) => updateTemplate.mutate({ id: template.id, visibility: next })}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setPendingDelete({ id: template.id, label: template.label })}
              >
                Delete
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
      <AddInheritedFieldDialog familyId={familyId} open={adding} onOpenChange={setAdding} />
      <Modal
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleteTemplate.isPending) {
            setPendingDelete(null);
            deleteTemplate.reset();
          }
        }}
        size="Small"
        header={<ModalHeader title="Delete inherited field?" />}
        content={
          <ModalContent
            description={
              pendingDelete
                ? `This removes “${pendingDelete.label}” from every child in this family. This cannot be undone.`
                : "This removes the field from every child in this family. This cannot be undone."
            }
          >
            {deleteTemplate.isError ? <p className="text-sm text-destructive">{deleteTemplate.error.message}</p> : null}
          </ModalContent>
        }
        footer={
          <ModalFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={deleteTemplate.isPending}
              onClick={() => setPendingDelete(null)}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={deleteTemplate.isPending} onClick={() => void confirmDelete()}>
              Delete
            </Button>
          </ModalFooter>
        }
      />
    </Card>
  );
}
