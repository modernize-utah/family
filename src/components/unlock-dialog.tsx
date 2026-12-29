"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { useUnlockSecrets } from "@/hooks/use-fields";

export function UnlockDialog({
  open,
  onOpenChange,
  onUnlocked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUnlocked?: () => void;
}) {
  const unlock = useUnlockSecrets();
  const [pin, setPin] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await unlock.mutateAsync({ pin });
    } catch {
      return;
    }
    setPin("");
    onUnlocked?.();
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setPin("");
        }
        onOpenChange(next);
      }}
      size="Small"
      onSubmit={onSubmit}
      header={
        <ModalHeader
          title="Show secret field"
          description="Enter your 6-digit pincode. You will not need to enter it again until you refresh the page."
        />
      }
      content={
        <ModalContent>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="unlockPin">Pincode</Label>
            <Input
              id="unlockPin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              required
            />
          </div>
          {unlock.isError ? <p className="text-sm text-destructive">{unlock.error.message}</p> : null}
        </ModalContent>
      }
      footer={
        <ModalFooter>
          <Button type="submit" disabled={unlock.isPending || pin.length !== 6}>
            Unlock
          </Button>
        </ModalFooter>
      }
    />
  );
}
