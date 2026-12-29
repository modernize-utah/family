"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { ValueKindSelect } from "@/components/value-kind-select";
import { VisibilitySelect } from "@/components/visibility-select";
import { useCreateFieldTemplate } from "@/hooks/use-fields";
import type { ValueKind, Visibility } from "@/server/privacy/constants";

const emptyForm = {
  label: "",
  valueKind: "short" as ValueKind,
  visibility: "immediate" as Visibility,
  secret: false,
};

export function AddInheritedFieldDialog({
  familyId,
  open,
  onOpenChange,
}: {
  familyId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createTemplate = useCreateFieldTemplate(familyId);
  const [form, setForm] = useState(emptyForm);

  function reset() {
    setForm(emptyForm);
    createTemplate.reset();
  }

  async function save(keepOpen: boolean) {
    await createTemplate.mutateAsync({
      label: form.label,
      valueKind: form.valueKind,
      visibility: form.visibility,
      secret: form.secret,
    });
    if (keepOpen) {
      setForm(emptyForm);
      return;
    }
    reset();
    onOpenChange(false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await save(false);
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
        }
        onOpenChange(next);
      }}
      onSubmit={onSubmit}
      header={<ModalHeader title="Add inherited field" description="Children fill in their own values. They cannot change these rules." />}
      content={
        <ModalContent>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newInheritedLabel">Label</Label>
            <Input
              id="newInheritedLabel"
              value={form.label}
              onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newInheritedKind">Type</Label>
            <ValueKindSelect
              id="newInheritedKind"
              value={form.valueKind}
              onChange={(valueKind) => setForm((current) => ({ ...current, valueKind }))}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <VisibilitySelect
              id="newInheritedVisibility"
              value={form.visibility}
              secret={form.secret}
              onChange={(visibility) => setForm((current) => ({ ...current, visibility }))}
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.secret}
                onChange={(event) => {
                  const secret = event.target.checked;
                  setForm((current) => ({
                    ...current,
                    secret,
                    visibility: secret && current.visibility === "public" ? "private" : current.visibility,
                  }));
                }}
              />
              Secret
            </label>
          </div>
          {createTemplate.isError ? <p className="text-sm text-destructive">{createTemplate.error.message}</p> : null}
        </ModalContent>
      }
      footer={
        <ModalFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={createTemplate.isPending || !form.label.trim()}
            onClick={() => void save(true)}
          >
            Save and add another
          </Button>
          <Button type="submit" disabled={createTemplate.isPending || !form.label.trim()}>
            Save
          </Button>
        </ModalFooter>
      }
    />
  );
}
