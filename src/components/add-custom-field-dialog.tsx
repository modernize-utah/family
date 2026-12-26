"use client";

import { FormEvent, useState } from "react";
import { CustomFieldValueInput } from "@/components/custom-field-value";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ValueKindSelect } from "@/components/value-kind-select";
import { VisibilitySelect } from "@/components/visibility-select";
import { fieldValueError } from "@/lib/custom-field-values";
import { useCreateField } from "@/hooks/use-fields";
import type { ValueKind, Visibility } from "@/server/privacy/constants";

const emptyForm = {
  label: "",
  value: "",
  valueKind: "short" as ValueKind,
  visibility: "immediate" as Visibility,
  secret: false,
  copyToFamilyMembers: false,
};

export function AddCustomFieldDialog({
  open,
  onOpenChange,
  canCopyToFamily,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canCopyToFamily: boolean;
}) {
  const createField = useCreateField();
  const [form, setForm] = useState(emptyForm);
  const valueError = form.value ? fieldValueError(form.value, form.valueKind) : null;

  function reset() {
    setForm(emptyForm);
    createField.reset();
  }

  async function save(keepOpen: boolean) {
    if (valueError) {
      return;
    }
    await createField.mutateAsync({
      label: form.label,
      value: form.value,
      valueKind: form.valueKind,
      visibility: form.visibility,
      secret: form.secret,
      copyToFamilyMembers: form.copyToFamilyMembers,
    });
    if (keepOpen) {
      setForm({ ...emptyForm, copyToFamilyMembers: form.copyToFamilyMembers });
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add custom field</DialogTitle>
          <DialogDescription>Create a field on your profile. Secret fields stay hidden until unlocked.</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newFieldLabel">Label</Label>
            <Input
              id="newFieldLabel"
              value={form.label}
              onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newFieldKind">Type</Label>
            <ValueKindSelect
              id="newFieldKind"
              value={form.valueKind}
              onChange={(valueKind) => setForm((current) => ({ ...current, valueKind, value: "" }))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newFieldValue">Value</Label>
            <CustomFieldValueInput
              id="newFieldValue"
              value={form.value}
              valueKind={form.valueKind}
              onChange={(value) => setForm((current) => ({ ...current, value }))}
            />
            {valueError && form.valueKind !== "range" && form.valueKind !== "number" ? (
              <p className="text-sm text-destructive">{valueError}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-3">
            <VisibilitySelect
              id="newFieldVisibility"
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
          {canCopyToFamily ? (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={form.copyToFamilyMembers}
                onChange={(event) => setForm((current) => ({ ...current, copyToFamilyMembers: event.target.checked }))}
              />
              <span>
                Copy this field to all family members
                <span className="mt-0.5 block text-muted-foreground">
                  Each person gets the same label and privacy rules, then fills in their own value.
                </span>
              </span>
            </label>
          ) : null}
          {createField.isError ? <p className="text-sm text-destructive">{createField.error.message}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={createField.isPending || !form.label.trim() || Boolean(valueError)}
              onClick={() => void save(true)}
            >
              Save and add another
            </Button>
            <Button type="submit" disabled={createField.isPending || !form.label.trim() || Boolean(valueError)}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
