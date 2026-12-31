"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { VisibilitySelect } from "@/components/visibility-select";
import { useDeleteMilestoneAttachment, useSaveMilestone, useUploadMilestoneAttachment } from "@/hooks/use-milestones";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES, ATTACHMENT_TOO_LARGE, attachmentTypeFor } from "@/lib/agent-attachments";
import {
  MILESTONE_ATTACHMENTS_PER_ITEM,
  MILESTONE_DESCRIPTION_MAX,
  MILESTONE_DETAIL_LABELS,
  MILESTONE_DETAIL_MAX,
  MILESTONE_LOCATION_MAX,
  MILESTONE_NAME_MAX,
  MILESTONE_TYPE_LABELS,
  MILESTONE_TYPES,
  milestoneNeedsDetail,
  normalizeMilestone,
  type Milestone,
  type MilestoneType,
} from "@/lib/milestones";
import type { Visibility } from "@/server/privacy/constants";

type Form = {
  name: string;
  type: MilestoneType;
  detail: string;
  description: string;
  location: string;
  date: string;
  visibility: Visibility;
};

function initialForm(milestone: Milestone | null): Form {
  return {
    name: milestone?.name ?? "",
    type: milestone?.type ?? "blessing",
    detail: milestone?.detail ?? "",
    description: milestone?.description ?? "",
    location: milestone?.location ?? "",
    date: milestone?.date ?? "",
    visibility: milestone?.visibility ?? "immediate",
  };
}

export function MilestoneEditorDialog({
  milestone,
  personId,
  onDone,
  onCancel,
}: {
  milestone: Milestone | null;
  personId?: string;
  onDone: (saved: Milestone) => void;
  onCancel: () => void;
}) {
  const save = useSaveMilestone(personId);
  const upload = useUploadMilestoneAttachment();
  const removeFile = useDeleteMilestoneAttachment();
  const [form, setForm] = useState<Form>(() => initialForm(milestone));
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const busy = save.isPending || upload.isPending || removeFile.isPending;
  const detailLabel = MILESTONE_DETAIL_LABELS[form.type];
  const kept = (milestone?.attachments ?? []).filter((attachment) => !removed.includes(attachment.id));

  function addFiles(list: FileList | null) {
    if (!list) {
      return;
    }
    const next = [...files];
    for (const file of Array.from(list)) {
      if (!attachmentTypeFor(file.name)) {
        setError("That file type isn't supported. Attach an image, PDF, Word, Excel, PowerPoint, or text file.");
        return;
      }
      if (file.size > ATTACHMENT_MAX_BYTES) {
        setError(ATTACHMENT_TOO_LARGE);
        return;
      }
      next.push(file);
    }
    if (kept.length + next.length > MILESTONE_ATTACHMENTS_PER_ITEM) {
      setError(`A milestone can have at most ${MILESTONE_ATTACHMENTS_PER_ITEM} files`);
      return;
    }
    setError(null);
    setFiles(next);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const draft = normalizeMilestone(form);
      const saved = await save.mutateAsync({ id: milestone?.id ?? null, draft });
      for (const attachmentId of removed) {
        await removeFile.mutateAsync({ milestoneId: saved.milestone.id, attachmentId });
      }
      for (const file of files) {
        await upload.mutateAsync({ milestoneId: saved.milestone.id, file });
      }
      onDone(saved.milestone);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The milestone could not be saved");
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => (!open && !busy ? onCancel() : undefined)}
      onSubmit={(event) => void onSubmit(event)}
      header={
        <ModalHeader
          title={milestone ? "Edit milestone" : "Add milestone"}
          description="Record the name, type, date, location, and a short description. Certificates and photos are optional."
        />
      }
      content={
        <ModalContent>
          <div className="flex flex-col gap-1">
            <Label htmlFor="milestone-name">Name</Label>
            <Input
              id="milestone-name"
              value={form.name}
              maxLength={MILESTONE_NAME_MAX}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="milestone-type">Type</Label>
            <select
              id="milestone-type"
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={form.type}
              onChange={(event) => {
                const type = event.target.value as MilestoneType;
                setForm({ ...form, type, detail: milestoneNeedsDetail(type) ? form.detail : "" });
              }}
            >
              {MILESTONE_TYPES.map((value) => (
                <option key={value} value={value}>
                  {MILESTONE_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          {detailLabel ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor="milestone-detail">{detailLabel}</Label>
              <Input
                id="milestone-detail"
                value={form.detail}
                maxLength={MILESTONE_DETAIL_MAX}
                onChange={(event) => setForm({ ...form, detail: event.target.value })}
                required
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-1">
            <Label htmlFor="milestone-description">Description</Label>
            <Textarea
              id="milestone-description"
              value={form.description}
              maxLength={MILESTONE_DESCRIPTION_MAX}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="milestone-location">Location</Label>
            <Input
              id="milestone-location"
              value={form.location}
              maxLength={MILESTONE_LOCATION_MAX}
              onChange={(event) => setForm({ ...form, location: event.target.value })}
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="milestone-date">Date</Label>
            <Input
              id="milestone-date"
              type="date"
              value={form.date}
              onChange={(event) => setForm({ ...form, date: event.target.value })}
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="milestone-visibility">Visibility</Label>
            <VisibilitySelect
              id="milestone-visibility"
              value={form.visibility}
              onChange={(visibility) => setForm({ ...form, visibility })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="milestone-files">Documents and images</Label>
            <Input id="milestone-files" type="file" accept={ATTACHMENT_ACCEPT} multiple onChange={(event) => addFiles(event.target.files)} />
            {kept.length > 0 || files.length > 0 ? (
              <ul className="flex flex-col gap-1 text-sm">
                {kept.map((attachment) => (
                  <li key={attachment.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{attachment.filename}</span>
                    <Button type="button" variant="secondary" onClick={() => setRemoved([...removed, attachment.id])}>
                      Remove
                    </Button>
                  </li>
                ))}
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2">
                    <span className="truncate">{file.name}</span>
                    <Button type="button" variant="secondary" onClick={() => setFiles(files.filter((_, item) => item !== index))}>
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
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
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </ModalFooter>
      }
    />
  );
}
