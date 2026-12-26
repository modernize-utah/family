"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { HiOutlineEye, HiOutlineEyeSlash } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { UnlockDialog } from "@/components/unlock-dialog";

type SecretRevealContextValue = {
  revealed: Set<string>;
  sessionUnlocked: boolean;
  requestReveal: (fieldId: string, unlocked: boolean) => void;
  hide: (fieldId: string) => void;
};

const SecretRevealContext = createContext<SecretRevealContextValue | null>(null);

export function SecretRevealProvider({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [sessionUnlocked, setSessionUnlocked] = useState(false);
  const pendingFieldId = useRef<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const reveal = useCallback((fieldId: string) => {
    setRevealed((current) => {
      const next = new Set(current);
      next.add(fieldId);
      return next;
    });
  }, []);

  const hide = useCallback((fieldId: string) => {
    setRevealed((current) => {
      const next = new Set(current);
      next.delete(fieldId);
      return next;
    });
  }, []);

  const requestReveal = useCallback(
    (fieldId: string, unlocked: boolean) => {
      if (unlocked || sessionUnlocked) {
        reveal(fieldId);
        return;
      }
      pendingFieldId.current = fieldId;
      setModalOpen(true);
    },
    [reveal, sessionUnlocked],
  );

  const value = useMemo(
    () => ({ revealed, sessionUnlocked, requestReveal, hide }),
    [revealed, sessionUnlocked, requestReveal, hide],
  );

  return (
    <SecretRevealContext.Provider value={value}>
      {children}
      <UnlockDialog
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) {
            pendingFieldId.current = null;
          }
        }}
        onUnlocked={() => {
          setSessionUnlocked(true);
          if (pendingFieldId.current) {
            reveal(pendingFieldId.current);
          }
          pendingFieldId.current = null;
          setModalOpen(false);
        }}
      />
    </SecretRevealContext.Provider>
  );
}

function useSecretReveal() {
  const context = useContext(SecretRevealContext);
  if (!context) {
    throw new Error("SecretRevealProvider is required");
  }
  return context;
}

export function SecretFieldValue({
  fieldId,
  label,
  value,
  valueKind = "short",
  unlocked,
  editable = false,
  onSave,
}: {
  fieldId: string;
  label: string;
  value: string | null;
  valueKind?: string;
  unlocked: boolean;
  editable?: boolean;
  onSave?: (value: string) => void;
}) {
  const { revealed, sessionUnlocked, requestReveal, hide } = useSecretReveal();
  const shown = revealed.has(fieldId) && value !== null;

  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        {shown && valueKind === "long" ? (
          editable ? (
            <Textarea
              key={`${fieldId}-${value ?? ""}`}
              defaultValue={value ?? ""}
              onBlur={(event) => onSave?.(event.target.value)}
            />
          ) : (
            <p className="text-sm whitespace-pre-wrap">{value}</p>
          )
        ) : shown ? (
          editable ? (
            <Input
              key={`${fieldId}-${value ?? ""}`}
              defaultValue={value ?? ""}
              onBlur={(event) => onSave?.(event.target.value)}
            />
          ) : (
            <p className="text-sm">{value}</p>
          )
        ) : (
          <Input value="••••••••" readOnly aria-label={`${label} hidden`} />
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={shown ? `Hide ${label}` : `Show ${label}`}
        onClick={() => (shown ? hide(fieldId) : requestReveal(fieldId, unlocked || sessionUnlocked))}
      >
        {shown ? <HiOutlineEyeSlash aria-hidden /> : <HiOutlineEye aria-hidden />}
      </Button>
    </div>
  );
}
