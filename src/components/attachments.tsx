"use client";

import { FileText, ImageIcon, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_TOO_LARGE,
  ATTACHMENT_UNSUPPORTED,
  ATTACHMENTS_MAX_TOTAL_BYTES,
  ATTACHMENTS_PER_MESSAGE,
  ATTACHMENTS_TOO_LARGE,
  attachmentKind,
  attachmentTypeFor,
  fileExtension,
  type AttachmentKind,
} from "@/lib/agent-attachments";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type Pending = { key: number; name: string; mediaType: string; preview?: string; file?: StoredAttachment };

/** A local copy of an image, so it shows before the upload ends. Other formats wait for the stored copy. */
const previewOf = (blob: Blob, mediaType: string) =>
  ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/bmp"].includes(mediaType) ? URL.createObjectURL(blob) : undefined;
const release = (item: Pending) => {
  if (item.preview) URL.revokeObjectURL(item.preview);
};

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

const discard = (file: StoredAttachment) => void api(file.url, { method: "DELETE" }).catch(() => undefined);

export type StoredAttachment = { id: string; filename: string; mediaType: string; size: number; url: string };

type UploadOptions = {
  path: string;
  /** Extra fields sent with each upload. */
  fields?: Record<string, string>;
  onProblem: (problem: string | null) => void;
  /** Why a file of this kind cannot be attached right now. */
  refuse?: (kind: AttachmentKind) => string | null;
};

export function useAttachmentUploads({ path, fields = {}, onProblem, refuse }: UploadOptions) {
  const [pending, setPending] = useState<Pending[]>([]);
  // Uploads finish out of order, so changes go through a ref that is always current.
  const current = useRef<Pending[]>([]);
  const nextKey = useRef(0);
  const update = (next: Pending[]) => {
    current.current = next;
    setPending(next);
  };
  useEffect(() => () => current.current.forEach(release), []);

  async function upload(item: Pending, file: File) {
    try {
      const body = await prepare(file, item.mediaType);
      if (body.size > ATTACHMENT_MAX_BYTES) throw new Error(ATTACHMENT_TOO_LARGE);
      if (body !== file && !item.preview && current.current.some((other) => other.key === item.key)) {
        const preview = previewOf(body, body.type);
        update(current.current.map((other) => (other.key === item.key ? { ...other, preview } : other)));
      }
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.set(name, value);
      form.set("file", body, file.name);
      const { attachment } = await api<{ attachment: StoredAttachment }>(path, { method: "POST", body: form });
      if (!current.current.some((other) => other.key === item.key)) return discard(attachment);
      const total = current.current.reduce((sum, other) => sum + (other.file?.size ?? 0), attachment.size);
      if (total > ATTACHMENTS_MAX_TOTAL_BYTES) {
        discard(attachment);
        throw new Error(ATTACHMENTS_TOO_LARGE);
      }
      update(current.current.map((other) => (other.key === item.key ? { ...other, mediaType: attachment.mediaType, file: attachment } : other)));
    } catch (error) {
      const failed = current.current.find((other) => other.key === item.key);
      if (!failed) return;
      release(failed);
      update(current.current.filter((other) => other.key !== item.key));
      onProblem(`${file.name}: ${error instanceof Error ? error.message : "That file couldn't be attached."}`);
    }
  }

  function add(files: File[]) {
    if (!files.length) return;
    let problem: string | null = null;
    for (const file of files) {
      const mediaType = attachmentTypeFor(file.name);
      const refused = mediaType ? refuse?.(attachmentKind(mediaType)) : null;
      if (!mediaType) problem = ATTACHMENT_UNSUPPORTED;
      else if (current.current.length >= ATTACHMENTS_PER_MESSAGE) problem = `You can attach up to ${ATTACHMENTS_PER_MESSAGE} files at a time.`;
      else if (attachmentKind(mediaType) !== "image" && file.size > ATTACHMENT_MAX_BYTES) problem = `${file.name}: ${ATTACHMENT_TOO_LARGE}`;
      else if (refused) problem = refused;
      else {
        const item = { key: nextKey.current++, name: file.name, mediaType, preview: previewOf(file, mediaType) };
        update([...current.current, item]);
        void upload(item, file);
      }
    }
    onProblem(problem);
  }

  function remove(item: Pending) {
    release(item);
    update(current.current.filter((other) => other.key !== item.key));
    if (item.file) discard(item.file);
  }

  /** Hands over the uploaded files and clears the list. */
  function take(): StoredAttachment[] {
    const files = current.current.flatMap(({ file }) => file ?? []);
    current.current.forEach(release);
    update([]);
    return files;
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

function PendingImage({ item, alone, onRemove }: { item: Pending; alone: boolean; onRemove: () => void }) {
  const [broken, setBroken] = useState(false);
  const src = (!broken && item.preview) || item.file?.url;
  return (
    <li title={item.name} className="relative max-w-full min-w-16 overflow-hidden rounded-lg border bg-muted">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={item.name}
          onError={() => setBroken(true)}
          className={cn("mx-auto block", alone ? "h-auto max-h-40 min-h-16 w-auto max-w-full object-contain" : "size-24 object-cover")}
        />
      ) : (
        <div role="img" aria-label={item.name} className="flex size-24 items-center justify-center text-muted-foreground">
          {item.file ? <ImageIcon className="size-6" aria-hidden /> : null}
        </div>
      )}
      {item.file ? null : (
        <div className="absolute inset-0 flex items-center justify-center bg-black/30 text-white">
          <Loader2 className="size-5 animate-spin" aria-label="Uploading" />
        </div>
      )}
      <button
        type="button"
        aria-label={`Remove ${item.name}`}
        title="Remove image"
        className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/70 text-white ring-1 ring-white/60 outline-none hover:bg-black focus-visible:ring-3 focus-visible:ring-ring"
        onClick={onRemove}
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </li>
  );
}

export function PendingAttachments({ attachments, onRemoved }: { attachments: Pick<ReturnType<typeof useAttachmentUploads>, "pending" | "remove">; onRemoved?: () => void }) {
  if (!attachments.pending.length) return null;
  const images = attachments.pending.filter((item) => attachmentKind(item.mediaType) === "image");
  const documents = attachments.pending.filter((item) => attachmentKind(item.mediaType) !== "image");
  const remove = (item: Pending) => {
    attachments.remove(item);
    onRemoved?.();
  };
  return (
    <ul aria-label="Attachments" className="flex max-h-[40dvh] flex-wrap items-start gap-2 overflow-y-auto">
      {images.map((item) => (
        <PendingImage key={item.key} item={item} alone={images.length === 1} onRemove={() => remove(item)} />
      ))}
      {documents.map((item) => (
        <li key={item.key} className="flex max-w-full items-center gap-2 rounded-lg border bg-muted/50 p-1 text-xs">
          {!item.file ? (
            <Loader2 className="m-1.5 size-4 shrink-0 animate-spin" aria-label="Uploading" />
          ) : (
            <FileText className="m-1.5 size-4 shrink-0" aria-hidden />
          )}
          <span className="max-w-48 truncate">{item.name}</span>
          <button
            type="button"
            aria-label={`Remove ${item.name}`}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => remove(item)}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

type SentFile = { url: string; mediaType: string; filename?: string; width?: number; height?: number };

/** Files in a sent message. Images and PDFs open in a new tab, and other documents download. */
export function AttachmentList({ files, align = "start" }: { files: SentFile[]; align?: "start" | "end" }) {
  if (align === "end") return <AttachmentRow files={files} align={align} />;
  const isImage = (file: SentFile) => attachmentKind(file.mediaType) === "image";
  return (
    <div className="flex flex-col gap-2">
      {[files.filter(isImage), files.filter((file) => !isImage(file))].map((group, index) =>
        group.length ? <AttachmentRow key={index} files={group} align={align} /> : null,
      )}
    </div>
  );
}

function AttachmentRow({ files, align }: { files: SentFile[]; align: "start" | "end" }) {
  return (
    <div className={cn("flex flex-wrap gap-2", align === "end" ? "justify-end" : "items-start")}>
      {files.map((file) => {
        const name = file.filename ?? "Attachment";
        const kind = attachmentKind(file.mediaType);
        // Reserving the space keeps the conversation from jumping while images load.
        const sized = file.width && file.height ? { width: file.width, height: file.height } : undefined;
        return kind === "image" ? (
          <a key={file.url} href={file.url} target="_blank" rel="noreferrer" className={sized ? "max-w-full" : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={file.url}
              alt={name}
              {...sized}
              loading={sized ? "lazy" : undefined}
              style={sized ? { width: Math.min(sized.width, (sized.width / sized.height) * (files.length > 1 ? 200 : 288)) } : undefined}
              className={cn("max-w-full rounded-lg border object-contain", sized ? "h-auto bg-muted" : "max-h-48")}
            />
          </a>
        ) : (
          <a
            key={file.url}
            href={file.url}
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
