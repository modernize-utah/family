"use client";

import { useState } from "react";
import { InterestEditorDialog } from "@/components/interest-editor-dialog";
import { InterestsGrid } from "@/components/interests-list";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { useDeleteInterest, useOwnInterests } from "@/hooks/use-interests";
import { INTEREST_KIND_LABELS, interestLevelLabel, type Interest, type InterestKind } from "@/lib/interests";

type View =
  | { mode: "closed" }
  | { mode: "add"; kind: InterestKind }
  | { mode: "view" | "edit"; id: string };

export function InterestsPanel() {
  const interests = useOwnInterests();
  const remove = useDeleteInterest();
  const [view, setView] = useState<View>({ mode: "closed" });
  const [confirming, setConfirming] = useState(false);

  if (interests.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading interests…</p>;
  }
  if (interests.isError || !interests.data) {
    return <p className="text-sm text-destructive">Interests could not be loaded.</p>;
  }

  const selected = "id" in view ? interests.data.find((interest) => interest.id === view.id) : undefined;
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
        <CardTitle>Interested In</CardTitle>
        <CardDescription>
          Share areas you enjoy and areas you would rather avoid. Levels run from 1 to 5.
        </CardDescription>
        <CardAction>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => go({ mode: "add", kind: "interested" })}>
              Add interest
            </Button>
            <Button type="button" variant="secondary" onClick={() => go({ mode: "add", kind: "not_interested" })}>
              Add not interested
            </Button>
          </div>
        </CardAction>
      </CardHeader>
      <CardContent>
        <InterestsGrid interests={interests.data} onOpen={(interest) => go({ mode: "view", id: interest.id })} />
      </CardContent>

      {view.mode === "add" ? (
        <InterestEditorDialog interest={null} kind={view.kind} onDone={() => go({ mode: "closed" })} onCancel={() => go({ mode: "closed" })} />
      ) : null}
      {view.mode === "edit" && selected ? (
        <InterestEditorDialog
          interest={selected}
          kind={selected.kind}
          onDone={() => go({ mode: "view", id: selected.id })}
          onCancel={() => go({ mode: "view", id: selected.id })}
        />
      ) : null}
      {view.mode === "view" && selected ? (
        <InterestViewDialog
          interest={selected}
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

function InterestViewDialog({
  interest,
  confirming,
  busy,
  error,
  onClose,
  onEdit,
  onConfirm,
  onCancelConfirm,
  onDelete,
}: {
  interest: Interest;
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
          title={interest.name}
          description={`${INTEREST_KIND_LABELS[interest.kind]} · ${interest.level}/5 · ${interestLevelLabel(interest.kind, interest.level)}`}
        />
      }
      content={
        <ModalContent>
          {interest.description ? <p className="text-sm">{interest.description}</p> : <p className="text-sm text-muted-foreground">No description.</p>}
          <p className="text-sm text-muted-foreground">Visible to {interest.visibility}.</p>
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
                {confirming ? <p>Delete “{interest.name}”? This cannot be undone.</p> : null}
              </>
            ) : null
          }
        >
          {confirming ? (
            <>
              <Button type="button" variant="secondary" disabled={busy} onClick={onCancelConfirm}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" disabled={busy} onClick={onDelete}>
                Delete forever
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="secondary" disabled={busy} onClick={onConfirm}>
                Delete
              </Button>
              <Button type="button" disabled={busy} onClick={onEdit}>
                Edit
              </Button>
            </>
          )}
        </ModalFooter>
      }
    />
  );
}
