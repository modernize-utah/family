import { attachmentKind } from "@/lib/agent-attachments";

export const MESSAGE_ATTACHMENTS_PATH = "/api/v1/messages/attachments";
export const messageAttachmentUrl = (id: string) => `${MESSAGE_ATTACHMENTS_PATH}/${encodeURIComponent(id)}`;

export type MessageAttachment = {
  id: string;
  filename: string;
  mediaType: string;
  size: number;
  url: string;
  /** Pixel size of an image. */
  width?: number;
  height?: number;
};

/** A short description of a message, for previews and notifications. */
export function messagePreview(message: { body: string; attachments?: Array<Pick<MessageAttachment, "mediaType">> }): string {
  const files = message.attachments ?? [];
  if (message.body || !files.length) return message.body;
  const noun = files.every((file) => attachmentKind(file.mediaType) === "image") ? "photo" : "file";
  return files.length === 1 ? `Sent a ${noun}` : `Sent ${files.length} ${noun}s`;
}
