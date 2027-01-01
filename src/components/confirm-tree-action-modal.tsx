"use client";

import { Button } from "@/components/ui/button";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";

export function ConfirmTreeActionModal({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  saving,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  saving: boolean;
  error: string | null;
  onConfirm: () => Promise<void>;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      header={<ModalHeader title={title} description={description} />}
      content={<ModalContent>Confirm this tree change.</ModalContent>}
      footer={
        <ModalFooter message={error ? <p className="text-sm text-destructive">{error}</p> : null}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" variant={destructive ? "destructive" : "default"} disabled={saving} onClick={() => void onConfirm()}>
            {saving ? "Saving…" : confirmLabel}
          </Button>
        </ModalFooter>
      }
    />
  );
}
