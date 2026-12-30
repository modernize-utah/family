"use client";

import { useRef, useState } from "react";
import { rememberRevealed } from "@/components/agent-fields";
import { UnlockDialog } from "@/components/unlock-dialog";
import { revealInfo } from "@/hooks/use-member-info";
import type { RevealedInfo } from "@/lib/member-info/types";

/** Runs an action that needs an unlock, asking for the pincode when the server wants one. */
export function useUnlock() {
  const [open, setOpen] = useState(false);
  const pending = useRef<(() => void) | null>(null);

  function ask(then: () => void) {
    pending.current = then;
    setOpen(true);
  }

  async function reveal(id: string, onDone: (r: RevealedInfo) => void, onError: (message: string) => void) {
    try {
      const result = await revealInfo(id);
      for (const value of Object.values(result.values)) {
        if (typeof value === "string" || typeof value === "number") rememberRevealed(String(value));
      }
      onDone(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not unlock";
      if (/pincode/i.test(message)) ask(() => void reveal(id, onDone, onError));
      else onError(message);
    }
  }

  const dialog = (
    <UnlockDialog
      open={open}
      onOpenChange={setOpen}
      onUnlocked={() => {
        setOpen(false);
        const next = pending.current;
        pending.current = null;
        next?.();
      }}
    />
  );
  return { ask, reveal, dialog };
}
