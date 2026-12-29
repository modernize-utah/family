import type { FilePart, ModelMessage, TextPart } from "ai";
import { randomUUID } from "node:crypto";
import { attachmentIdFromUrl, attachmentKind, attachmentUrl, modelInputs, type AiInputs, type AttachmentKind } from "@/lib/agent-attachments";
import type { AiModel } from "@/lib/ai";
import type { ChatMessage, ChatPart } from "@/server/ai/conversation";
import type { AgentAttachmentData } from "@/server/db/ai-records";

export const DOCUMENT_MAX_CHARS = 60_000;
/** Limits on what one model call carries. The newest attachments win. */
export const TURN_MAX_ATTACHMENTS = 10;
export const TURN_MAX_BYTES = 12 * 1024 * 1024;
const TURN_MAX_CHARS = 120_000;

export const withInputs = (model: AiModel): AiModel & AiInputs => ({
  ...model,
  ...modelInputs(model.provider, model.modelId, model.inputModalities ?? []),
});

export const attachmentPart = (file: { id: string; filename: string; mediaType: string }): ChatPart => ({
  type: "file",
  mediaType: file.mediaType,
  filename: file.filename,
  url: attachmentUrl(file.id),
});

export function attachmentsIn(messages: ChatMessage[]) {
  return messages.flatMap((message) =>
    message.role !== "user"
      ? []
      : message.parts.flatMap((part) => {
          const id = part.type === "file" ? attachmentIdFromUrl(part.url) : null;
          return id ? [{ id, kind: attachmentKind(String(part.mediaType ?? "")) }] : [];
        }),
  );
}

export const kindsOf = (files: Array<{ mediaType: string }>): AttachmentKind[] => files.map((file) => attachmentKind(file.mediaType));

/** The file as the model receives it, or null when it is sent as text. */
export function nativeFile(file: AgentAttachmentData, inputs: AiInputs): FilePart | null {
  const kind = attachmentKind(file.mediaType);
  if ((kind === "image" && inputs.readsImages) || (kind === "pdf" && inputs.readsDocuments)) {
    return { type: "file", mediaType: file.mediaType, filename: file.filename, data: new Uint8Array(file.data) };
  }
  return null;
}

/**
 * Converts history for the model with attachment contents filled in.
 * Stored attachments use relative URLs, which the converter cannot parse.
 */
export async function convertWithAttachments(
  history: ChatMessage[],
  files: AgentAttachmentData[],
  inputs: AiInputs,
  convert: (messages: ChatMessage[]) => Promise<ModelMessage[]>,
): Promise<ModelMessage[]> {
  const marker = `${randomUUID()}:`;
  const byId = new Map(files.map((file) => [file.id, file]));
  const content = new Map<string, Array<TextPart | FilePart>>();
  const slots: Array<{ key: string; part: ChatPart }> = [];
  const marked = history.map((message) =>
    message.role !== "user"
      ? message
      : {
          ...message,
          parts: message.parts.map((part) => {
            if (part.type !== "file") return part;
            const key = `${marker}${slots.length}`;
            slots.push({ key, part });
            return { type: "text", text: key };
          }),
        },
  );

  let chars = TURN_MAX_CHARS;
  let bytes = TURN_MAX_BYTES;
  for (const { key, part } of slots.reverse()) {
    const label = JSON.stringify(String(part.filename ?? "file"));
    const file = byId.get(attachmentIdFromUrl(part.url) ?? "");
    const native = file ? nativeFile(file, inputs) : null;
    if (file && native && file.data.length <= bytes) {
      bytes -= file.data.length;
      content.set(key, [{ type: "text", text: `Attached file ${label}:` }, native]);
    } else if (file?.text && !native && chars > 1000) {
      const text = file.text.length > chars ? `${file.text.slice(0, chars)}\n[Cut off to save space.]` : file.text;
      chars -= text.length;
      content.set(key, [{ type: "text", text: `<attachment name=${label}>\n${text}\n</attachment>` }]);
    } else {
      content.set(key, [{ type: "text", text: `[The earlier attachment ${label} is no longer included. Ask the user to attach it again if it is needed.]` }]);
    }
  }

  const converted = await convert(marked);
  if (content.size === 0) return converted;
  return converted.map((message): ModelMessage => {
    if (message.role !== "user" || typeof message.content === "string") return message;
    const parts = message.content;
    return { ...message, content: parts.flatMap<(typeof parts)[number]>((part) => (part.type === "text" && content.get(part.text)) || [part]) };
  });
}
