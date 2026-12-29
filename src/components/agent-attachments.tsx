"use client";

import type { FileUIPart, UIMessage } from "ai";
import { AttachmentList, useAttachmentUploads } from "@/components/attachments";
import { attachmentIdFromUrl, attachmentKind, modelForAttachments, NO_ATTACHMENT_MODEL, type AttachmentKind } from "@/lib/agent-attachments";
import type { AiModelChoice } from "@/lib/ai";

export { PendingAttachments } from "@/components/attachments";

export const fileParts = (message: UIMessage): FileUIPart[] =>
  message.role === "user" ? message.parts.filter((part): part is FileUIPart => part.type === "file" && Boolean(attachmentIdFromUrl(part.url))) : [];

/** Kinds of the recent attachments the server will send along. */
export const sentKinds = (messages: UIMessage[]): AttachmentKind[] =>
  messages
    .slice(-29)
    .flatMap(fileParts)
    .slice(-10)
    .map((part) => attachmentKind(part.mediaType));

export function useAttachments(personId: string, models: AiModelChoice[], onProblem: (problem: string | null) => void) {
  const uploads = useAttachmentUploads({
    path: "/api/agent/attachments",
    fields: { personId },
    onProblem,
    refuse: (kind) => (!models[0] || !modelForAttachments(models, models[0], [kind]) ? NO_ATTACHMENT_MODEL : null),
  });
  return {
    ...uploads,
    take: (): FileUIPart[] =>
      uploads.take().map((file) => ({ type: "file", mediaType: file.mediaType, filename: file.filename, url: file.url })),
  };
}

export function SentAttachments({ parts }: { parts: FileUIPart[] }) {
  return <AttachmentList files={parts} align="end" />;
}
