"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { HiOutlineEye, HiOutlineEyeSlash } from "react-icons/hi2";
import { CustomFieldValueDisplay, CustomFieldValueInput } from "@/components/custom-field-value";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UnlockDialog } from "@/components/unlock-dialog";

type SecretRevealContextValue = {
  revealed: Set<string>;
  sessionUnlocked: boolean;
  requestReveal: (fieldId: string, unlocked: boolean) => void;
  hide: (fieldId: string) => void;
  /** Forgets an unlock the server no longer honors, so the next reveal asks again. */
  expire: (fieldId: string) => void;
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

  const expire = useCallback(
    (fieldId: string) => {
      setSessionUnlocked(false);
      hide(fieldId);
    },
    [hide],
  );

  const value = useMemo(
    () => ({ revealed, sessionUnlocked, requestReveal, hide, expire }),
    [revealed, sessionUnlocked, requestReveal, hide, expire],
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

export function useSecretReveal() {
  const context = useContext(SecretRevealContext);
  if (!context) {
    throw new Error("SecretRevealProvider is required");
  }
  return context;
}

function SecretEditableValue({
  value,
  valueKind,
  onSave,
}: {
  value: string;
  valueKind?: string;
  onSave?: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <CustomFieldValueInput
      value={draft}
      valueKind={valueKind}
      onChange={setDraft}
      onCommit={(next) => onSave?.(next)}
    />
  );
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
        {shown ? (
          editable ? (
            <SecretEditableValue
              key={`${fieldId}-${value ?? ""}`}
              value={value ?? ""}
              valueKind={valueKind}
              onSave={onSave}
            />
          ) : (
            <CustomFieldValueDisplay value={value} valueKind={valueKind} />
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
