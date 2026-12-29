"use client";

import type { FileUIPart, UIMessage } from "ai";
import { FileText, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_TOO_LARGE,
  ATTACHMENT_UNSUPPORTED,
  ATTACHMENTS_MAX_TOTAL_BYTES,
  ATTACHMENTS_PER_MESSAGE,
  ATTACHMENTS_TOO_LARGE,
  attachmentIdFromUrl,
  attachmentKind,
  attachmentTypeFor,
  fileExtension,
  modelForAttachments,
  NO_ATTACHMENT_MODEL,
  type AgentAttachment,
  type AttachmentKind,
} from "@/lib/agent-attachments";
import type { AiModelChoice } from "@/lib/ai";
import { api } from "@/lib/api";

export const fileParts = (message: UIMessage): FileUIPart[] =>
  message.role === "user" ? message.parts.filter((part): part is FileUIPart => part.type === "file" && Boolean(attachmentIdFromUrl(part.url))) : [];

/** Kinds of the recent attachments the server will send along. */
export const sentKinds = (messages: UIMessage[]): AttachmentKind[] =>
  messages
    .slice(-29)
    .flatMap(fileParts)
    .slice(-10)
    .map((part) => attachmentKind(part.mediaType));

type Pending = { key: number; name: string; mediaType: string; file?: AgentAttachment };

/** Converts images the server cannot take as they are, such as large photos and iPhone HEIC files. */
async function prepare(file: File, mediaType: string): Promise<Blob> {
  const convertible = !["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/tiff"].includes(mediaType);
  if (attachmentKind(mediaType) !== "image" || (!convertible && file.size <= ATTACHMENT_MAX_BYTES)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That image couldn't be read. Try a JPEG or PNG.");
  }
  try {
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("That image couldn't be read.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new Error("That image couldn't be read.");
    return blob;
  } finally {
    bitmap.close();
  }
}

const discard = (file: AgentAttachment) => void api(file.url, { method: "DELETE" }).catch(() => undefined);

export function useAttachments(personId: string, models: AiModelChoice[], onProblem: (problem: string | null) => void) {
  const [pending, setPending] = useState<Pending[]>([]);
  // Uploads finish out of order, so changes go through a ref that is always current.
  const current = useRef<Pending[]>([]);
  const nextKey = useRef(0);
  const update = (next: Pending[]) => {
    current.current = next;
    setPending(next);
  };

  async function upload(item: Pending, file: File) {
    try {
      const body = await prepare(file, item.mediaType);
      if (body.size > ATTACHMENT_MAX_BYTES) throw new Error(ATTACHMENT_TOO_LARGE);
      const form = new FormData();
      form.set("personId", personId);
      form.set("file", body, file.name);
      const { attachment } = await api<{ attachment: AgentAttachment }>("/api/agent/attachments", { method: "POST", body: form });
      if (!current.current.some((other) => other.key === item.key)) return discard(attachment);
      const total = current.current.reduce((sum, other) => sum + (other.file?.size ?? 0), attachment.size);
      if (total > ATTACHMENTS_MAX_TOTAL_BYTES) {
        discard(attachment);
        throw new Error(ATTACHMENTS_TOO_LARGE);
      }
      update(current.current.map((other) => (other.key === item.key ? { ...other, mediaType: attachment.mediaType, file: attachment } : other)));
    } catch (error) {
      if (!current.current.some((other) => other.key === item.key)) return;
      update(current.current.filter((other) => other.key !== item.key));
      onProblem(`${file.name}: ${error instanceof Error ? error.message : "That file couldn't be attached."}`);
    }
  }

  function add(files: File[]) {
    if (!files.length) return;
    let problem: string | null = null;
    for (const file of files) {
      const mediaType = attachmentTypeFor(file.name);
      if (!mediaType) problem = ATTACHMENT_UNSUPPORTED;
      else if (current.current.length >= ATTACHMENTS_PER_MESSAGE) problem = `You can attach up to ${ATTACHMENTS_PER_MESSAGE} files at a time.`;
      else if (attachmentKind(mediaType) !== "image" && file.size > ATTACHMENT_MAX_BYTES) problem = `${file.name}: ${ATTACHMENT_TOO_LARGE}`;
      else if (!models[0] || !modelForAttachments(models, models[0], [attachmentKind(mediaType)])) problem = NO_ATTACHMENT_MODEL;
      else {
        const item = { key: nextKey.current++, name: file.name, mediaType };
        update([...current.current, item]);
        void upload(item, file);
      }
    }
    onProblem(problem);
  }

  function remove(item: Pending) {
    update(current.current.filter((other) => other.key !== item.key));
    if (item.file) discard(item.file);
  }

  /** Hands over the uploaded files and clears the list. */
  function take(): FileUIPart[] {
    const parts = current.current.flatMap(({ file }): FileUIPart[] =>
      file ? [{ type: "file", mediaType: file.mediaType, filename: file.filename, url: file.url }] : [],
    );
    update([]);
    return parts;
  }

  return {
    pending,
    add,
    remove,
    take,
    uploading: pending.some((item) => !item.file),
    kinds: pending.map((item) => attachmentKind(item.mediaType)),
  };
}

const typeLabel = (name: string) => fileExtension(name).toUpperCase();

export function PendingAttachments({ attachments }: { attachments: ReturnType<typeof useAttachments> }) {
  if (!attachments.pending.length) return null;
  return (
    <ul aria-label="Attachments" className="flex flex-wrap gap-2">
      {attachments.pending.map((item) => (
        <li key={item.key} className="flex max-w-full items-center gap-2 rounded-lg border bg-muted/50 p-1 text-xs">
          {!item.file ? (
            <Loader2 className="m-1.5 size-4 shrink-0 animate-spin" aria-label="Uploading" />
          ) : attachmentKind(item.file.mediaType) === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.file.url} alt="" className="size-7 shrink-0 rounded object-cover" />
          ) : (
            <FileText className="m-1.5 size-4 shrink-0" aria-hidden />
          )}
          <span className="max-w-48 truncate">{item.name}</span>
          <button
            type="button"
            aria-label={`Remove ${item.name}`}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => attachments.remove(item)}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SentAttachments({ parts }: { parts: FileUIPart[] }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {parts.map((part) => {
        const name = part.filename ?? "Attachment";
        const kind = attachmentKind(part.mediaType);
        return kind === "image" ? (
          <a key={part.url} href={part.url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={part.url} alt={name} className="max-h-48 max-w-full rounded-lg border object-contain" />
          </a>
        ) : (
          <a
            key={part.url}
            href={part.url}
            {...(kind === "pdf" ? { target: "_blank", rel: "noreferrer" } : { download: name })}
            className="flex max-w-full items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm hover:bg-muted"
          >
            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0">
              <span className="block truncate">{name}</span>
              <span className="block text-xs text-muted-foreground">{typeLabel(name)}</span>
            </span>
          </a>
        );
      })}
    </div>
  );
}
