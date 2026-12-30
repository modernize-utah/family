"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { VisibilitySelect } from "@/components/visibility-select";
import { useSaveInterest } from "@/hooks/use-interests";
import {
  INTEREST_DESCRIPTION_MAX,
  INTEREST_KIND_LABELS,
  INTEREST_KINDS,
  INTEREST_LEVEL_LABELS,
  INTEREST_LEVELS,
  INTEREST_NAME_MAX,
  normalizeInterest,
  type Interest,
  type InterestKind,
  type InterestLevel,
} from "@/lib/interests";
import type { Visibility } from "@/server/privacy/constants";

type Form = {
  kind: InterestKind;
  name: string;
  description: string;
  level: InterestLevel;
  visibility: Visibility;
};

function initialForm(interest: Interest | null, kind: InterestKind): Form {
  return {
    kind: interest?.kind ?? kind,
    name: interest?.name ?? "",
    description: interest?.description ?? "",
    level: interest?.level ?? 3,
    visibility: interest?.visibility ?? "immediate",
  };
}

export function InterestEditorDialog({
  interest,
  kind,
  onDone,
  onCancel,
}: {
  interest: Interest | null;
  kind: InterestKind;
  onDone: () => void;
  onCancel: () => void;
}) {
  const save = useSaveInterest();
  const [form, setForm] = useState<Form>(() => initialForm(interest, kind));
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const draft = normalizeInterest(form);
      await save.mutateAsync({ id: interest?.id ?? null, draft });
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The interest could not be saved");
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => (!open && !save.isPending ? onCancel() : undefined)}
      onSubmit={(event) => void onSubmit(event)}
      header={
        <ModalHeader
          title={interest ? `Edit ${INTEREST_KIND_LABELS[form.kind]}` : `Add ${INTEREST_KIND_LABELS[form.kind]}`}
          description={
            form.kind === "interested"
              ? "Name the area, describe what you enjoy, and rate it from sometimes enjoy to might want to major in."
              : "Name the area, describe what you dislike, and rate it from can handle to loath."
          }
        />
      }
      content={
        <ModalContent>
          <div className="flex flex-col gap-1">
            <Label htmlFor="interest-kind">List</Label>
            <select
              id="interest-kind"
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={form.kind}
              onChange={(event) => setForm({ ...form, kind: event.target.value as InterestKind })}
            >
              {INTEREST_KINDS.map((value) => (
                <option key={value} value={value}>
                  {INTEREST_KIND_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="interest-name">Name</Label>
            <Input
              id="interest-name"
              value={form.name}
              maxLength={INTEREST_NAME_MAX}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="interest-description">Description</Label>
            <Textarea
              id="interest-description"
              value={form.description}
              maxLength={INTEREST_DESCRIPTION_MAX}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="interest-level">Level</Label>
            <select
              id="interest-level"
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={form.level}
              onChange={(event) => setForm({ ...form, level: Number(event.target.value) as InterestLevel })}
            >
              {INTEREST_LEVELS.map((value) => (
                <option key={value} value={value}>
                  {value} · {INTEREST_LEVEL_LABELS[form.kind][value]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="interest-visibility">Visibility</Label>
            <VisibilitySelect
              id="interest-visibility"
              value={form.visibility}
              onChange={(visibility) => setForm({ ...form, visibility })}
            />
          </div>
        </ModalContent>
      }
      footer={
        <ModalFooter
          message={
            error ? (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            ) : null
          }
        >
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </ModalFooter>
      }
    />
  );
}
