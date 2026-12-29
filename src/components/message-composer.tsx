"use client";

import { Paperclip } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { PendingAttachments, useAttachmentUploads } from "@/components/attachments";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ATTACHMENT_ACCEPT, pastedFiles } from "@/lib/agent-attachments";
import { MESSAGE_ATTACHMENTS_PATH } from "@/lib/message-attachments";
import { cn } from "@/lib/utils";

/** Draft text and attachments for one message, with paste and drop handling for the surrounding pane. */
export function useMessageDraft({ disabled = false }: { disabled?: boolean } = {}) {
  const [body, setBody] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const attachments = useAttachmentUploads({ path: MESSAGE_ATTACHMENTS_PATH, onProblem: setNotice });
  const pane = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const locked = disabled || sending;
  const canSend = !locked && !attachments.uploading && Boolean(body.trim() || attachments.pending.length);

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (locked || event.defaultPrevented || !event.clipboardData) return;
    const files = pastedFiles(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    attachments.add(files);
    input.current?.focus();
  });

  // Clicking the conversation leaves focus on the page body, so listen on the document.
  useEffect(() => {
    let engaged: boolean | null = null;
    const track = (event: Event) => {
      engaged = Boolean(pane.current?.contains(event.target as Node));
    };
    const paste = (event: ClipboardEvent) => {
      const target = event.target as Node;
      if (!pane.current) return;
      // Before any interaction, an open assistant panel has the first claim on a paste.
      const wanted = engaged ?? !document.querySelector("#agent-panel:not(.hidden)");
      if (pane.current.contains(target) || (wanted && target === document.body)) onPaste(event);
    };
    document.addEventListener("pointerdown", track, true);
    document.addEventListener("focusin", track, true);
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("pointerdown", track, true);
      document.removeEventListener("focusin", track, true);
      document.removeEventListener("paste", paste);
    };
  }, []);

  /** Sends the draft. It is cleared only after `deliver` succeeds. */
  async function submit(deliver: (text: string, attachmentIds: string[]) => Promise<unknown>) {
    if (!canSend || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setNotice(null);
    try {
      await deliver(
        body.trim(),
        attachments.pending.flatMap(({ file }) => file?.id ?? []),
      );
      setBody((current) => (current === body ? "" : current));
      attachments.take();
    } catch {
      // The caller shows the error, and the draft stays for another try.
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  const paneProps = {
    ref: pane,
    onDragOver: (event: DragEvent) => {
      if (locked || !event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (event: DragEvent) => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      setDragging(false);
      if (!locked) attachments.add([...event.dataTransfer.files]);
    },
  };

  return { body, setBody, notice, setNotice, sending, dragging: dragging && !locked, attachments, input, locked, canSend, submit, paneProps };
}

type Draft = ReturnType<typeof useMessageDraft>;

export function DropHint({ draft }: { draft: Draft }) {
  return draft.dragging ? (
    <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-background/90 text-sm font-medium">
      Drop files to attach them
    </div>
  ) : null;
}

export function MessageComposer({
  draft,
  placeholder,
  error,
  disableWhileSending = false,
  onSend,
}: {
  draft: Draft;
  placeholder: string;
  error?: string | null;
  disableWhileSending?: boolean;
  onSend: () => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const { attachments, input } = draft;
  const disabled = draft.locked && (disableWhileSending || !draft.sending);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSend();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSend();
    }
  }

  return (
    <form className="border-t border-border p-4" onSubmit={onSubmit}>
      <div
        className={cn(
          "rounded-lg border border-input transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
          disabled && "bg-input/50 opacity-50 dark:bg-input/80",
        )}
      >
        {attachments.pending.length ? (
          <fieldset disabled={draft.sending} className="min-w-0 px-2 pt-2">
            <PendingAttachments attachments={attachments} onRemoved={() => input.current?.focus()} />
          </fieldset>
        ) : null}
        <Textarea
          ref={input}
          aria-label="Message"
          value={draft.body}
          onChange={(event) => {
            draft.setBody(event.target.value);
            draft.setNotice(null);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          className="max-h-48 border-0 focus-visible:ring-0 disabled:bg-transparent disabled:opacity-100 dark:bg-transparent dark:disabled:bg-transparent"
        />
      </div>
      {draft.notice ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {draft.notice}
        </p>
      ) : null}
      {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
      <div className="mt-2 flex items-center justify-between">
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          accept={ATTACHMENT_ACCEPT}
          aria-label="Choose files to attach"
          onChange={(event) => {
            attachments.add([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Attach files"
          title="Attach images or documents"
          disabled={draft.locked}
          onClick={() => picker.current?.click()}
        >
          <Paperclip aria-hidden />
        </Button>
        <Button type="submit" disabled={!draft.canSend}>
          Send
        </Button>
      </div>
    </form>
  );
}
