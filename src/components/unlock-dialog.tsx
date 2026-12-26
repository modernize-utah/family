"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUnlockSecrets } from "@/hooks/use-fields";

export function UnlockDialog({ onUnlocked }: { onUnlocked?: () => void }) {
  const unlock = useUnlockSecrets();
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await unlock.mutateAsync(pin ? { pin } : { password });
    setPin("");
    setPassword("");
    onUnlocked?.();
  }

  return (
    <form className="flex flex-col gap-3 rounded-md border p-3" onSubmit={onSubmit}>
      <p className="text-sm text-muted-foreground">Enter your 6-digit PIN or Modernize Utah password to show secrets.</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="unlockPin">PIN</Label>
        <Input
          id="unlockPin"
          inputMode="numeric"
          autoComplete="off"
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
      <Button
        type="submit"
        disabled={unlock.isPending || (!pin && (password.length < 12 || password.length > 128))}
      >
        Unlock secrets
      </Button>
    </form>
  );
}
