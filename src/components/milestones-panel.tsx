"use client";

import { useState } from "react";
import { MilestoneEditorDialog } from "@/components/milestone-editor-dialog";
import { formatMilestoneDate, MilestoneAttachments, MilestonesGrid } from "@/components/milestones-list";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { useDeleteMilestone, useMilestones } from "@/hooks/use-milestones";
import { milestoneTypeLabel, type Milestone } from "@/lib/milestones";

type View = { mode: "closed" } | { mode: "add" } | { mode: "view" | "edit"; id: string };

export function MilestonesPanel({ personId }: { personId?: string }) {
  const milestones = useMilestones(personId);
  const remove = useDeleteMilestone();
  const [view, setView] = useState<View>({ mode: "closed" });
  const [confirming, setConfirming] = useState(false);

  if (milestones.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading milestones…</p>;
  }
  if (milestones.isError || !milestones.data) {
    return <p className="text-sm text-destructive">Milestones could not be loaded.</p>;
  }

  const selected = "id" in view ? milestones.data.milestones.find((milestone) => milestone.id === view.id) : undefined;
  const canEdit = milestones.data.canEdit;
  const busy = remove.isPending;

  function go(next: View) {
    remove.reset();
    setConfirming(false);
    setView(next);
  }

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      go({ mode: "closed" });
    } catch {
      // The mutation error is shown in the dialog.
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Milestones</CardTitle>
        <CardDescription>Keep important dates, with optional certificates, diplomas, and photos.</CardDescription>
        {canEdit ? (
          <CardAction>
            <Button type="button" onClick={() => go({ mode: "add" })}>
              Add milestone
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        <MilestonesGrid
          milestones={milestones.data.milestones}
          onOpen={(milestone) => go({ mode: "view", id: milestone.id })}
        />
      </CardContent>

      {view.mode === "add" ? (
        <MilestoneEditorDialog personId={personId} milestone={null} onDone={() => go({ mode: "closed" })} onCancel={() => go({ mode: "closed" })} />
      ) : null}
      {view.mode === "edit" && selected ? (
        <MilestoneEditorDialog
          personId={personId}
          milestone={selected}
          onDone={() => go({ mode: "view", id: selected.id })}
          onCancel={() => go({ mode: "view", id: selected.id })}
        />
      ) : null}
      {view.mode === "view" && selected ? (
        <MilestoneViewDialog
          milestone={selected}
          canEdit={canEdit}
          confirming={confirming}
          busy={busy}
          error={remove.error}
          onClose={() => (!busy ? go({ mode: "closed" }) : undefined)}
          onEdit={() => go({ mode: "edit", id: selected.id })}
          onConfirm={() => setConfirming(true)}
          onCancelConfirm={() => go({ mode: "view", id: selected.id })}
          onDelete={() => void run(() => remove.mutateAsync(selected.id))}
        />
      ) : null}
    </Card>
  );
}

function MilestoneViewDialog({
  milestone,
  canEdit,
  confirming,
  busy,
  error,
  onClose,
  onEdit,
  onConfirm,
  onCancelConfirm,
  onDelete,
}: {
  milestone: Milestone;
  canEdit: boolean;
  confirming: boolean;
  busy: boolean;
  error: Error | null;
  onClose: () => void;
  onEdit: () => void;
  onConfirm: () => void;
  onCancelConfirm: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal
      open
      onOpenChange={(open) => (!open ? onClose() : undefined)}
      header={
        <ModalHeader
          title={milestone.name}
          description={`${milestoneTypeLabel(milestone)} · ${formatMilestoneDate(milestone.date)} · ${milestone.location}`}
        />
      }
      content={
        <ModalContent>
          <p className="text-sm">{milestone.description}</p>
          <MilestoneAttachments milestone={milestone} />
          <p className="text-sm text-muted-foreground">Visible to {milestone.visibility}.</p>
        </ModalContent>
      }
      footer={
        <ModalFooter
          message={
            error || confirming ? (
              <>
                {error ? (
                  <p role="alert" className="text-destructive">
                    {error.message}
                  </p>
                ) : null}
                {confirming ? <p>Delete “{milestone.name}”? This cannot be undone.</p> : null}
              </>
            ) : null
          }
        >
          {canEdit && confirming ? (
            <>
              <Button type="button" variant="secondary" disabled={busy} onClick={onCancelConfirm}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" disabled={busy} onClick={onDelete}>
                Delete forever
              </Button>
            </>
          ) : canEdit ? (
            <>
              <Button type="button" variant="secondary" disabled={busy} onClick={onConfirm}>
                Delete
              </Button>
              <Button type="button" disabled={busy} onClick={onEdit}>
                Edit
              </Button>
            </>
          ) : (
            <Button type="button" variant="secondary" onClick={onClose}>
              Close
            </Button>
          )}
        </ModalFooter>
      }
    />
  );
}
