"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const [password, setPassword] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await unlock.mutateAsync(pin ? { pin } : { password });
    } catch {
      return;
    }
    setPin("");
    setPassword("");
    onUnlocked?.();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setPin("");
          setPassword("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Show secret field</DialogTitle>
          <DialogDescription>Enter your 6-digit pincode or Modernize Utah password. You will not need to enter it again until you refresh the page.</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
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
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="unlockPassword">Password</Label>
            <Input
              id="unlockPassword"
              type="password"
              autoComplete="current-password"
              minLength={12}
              maxLength={128}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          {unlock.isError ? <p className="text-sm text-destructive">{unlock.error.message}</p> : null}
          <Button type="submit" disabled={unlock.isPending || (!pin && (password.length < 12 || password.length > 128))}>
            Unlock
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
