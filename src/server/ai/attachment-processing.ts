import sharp from "sharp";
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_TOO_LARGE,
  ATTACHMENT_UNSUPPORTED,
  attachmentKind,
  attachmentTypeFor,
  fileExtension,
} from "@/lib/agent-attachments";
import { DOCUMENT_MAX_CHARS } from "@/server/ai/attachments";
import { clipText, extractDocumentText } from "@/server/ai/document-text";
import type { AgentAttachmentData } from "@/server/db/ai-records";
import { sniffImageType } from "@/server/favorites/image";
import { ValidationError } from "@/server/tenancy/errors";

export const PDF_MAX_PAGES = 50;
const IMAGE_MAX_EDGE = 2000;
const IMAGE_UNREADABLE = "That image couldn't be read. Try a JPEG or PNG.";

export function cleanFilename(name: string) {
  const base = (name.split(/[\\/]/).pop() ?? "")
    .replace(/[\x00-\x1f\x7f"<>\u202a-\u202e\u2066-\u2069]/g, "")
    .trim();
  if (base.length <= 120) return base || "file";
  const extension = fileExtension(base).slice(0, 10);
  return `${base.slice(0, 100)}.${extension}`;
}

function isSupportedImage(data: Buffer) {
  if (sniffImageType(data)) return true;
  const head = data.toString("latin1", 0, 12);
  return (
    head.startsWith("GIF87a") ||
    head.startsWith("GIF89a") ||
    head.startsWith("II*\0") ||
    head.startsWith("MM\0*") ||
    /^ftyp(avif|avis)$/.test(head.slice(4))
  );
}

/** Re-encodes as JPEG, which every provider accepts. This also drops location and other metadata. */
export async function processImage(data: Buffer) {
  if (!isSupportedImage(data)) throw new ValidationError(IMAGE_UNREADABLE);
  try {
    return await sharp(data, { limitInputPixels: 50_000_000, autoOrient: true })
      .resize({ width: IMAGE_MAX_EDGE, height: IMAGE_MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85 })
      .toBuffer();
  } catch {
    throw new ValidationError(IMAGE_UNREADABLE);
  }
}

/** Checks that a PDF opens and is a reasonable length, and returns its text layer. */
export async function readPdf(data: Buffer) {
  if (!data.subarray(0, 1024).includes("%PDF-")) throw new ValidationError("That PDF couldn't be read.");
  const { getDocumentProxy, extractText } = await import("unpdf");
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(data), { verbosity: 0 });
  } catch (error) {
    throw new ValidationError(
      error instanceof Error && error.name === "PasswordException"
        ? "That PDF is password protected. Remove the password and try again."
        : "That PDF couldn't be read.",
    );
  }
  try {
    if (pdf.numPages < 1) throw new ValidationError("That PDF has no pages.");
    if (pdf.numPages > PDF_MAX_PAGES) throw new ValidationError(`PDFs can have up to ${PDF_MAX_PAGES} pages.`);
    const pages: string[] = [];
    let length = 0;
    for (let page = 1; page <= pdf.numPages && length <= DOCUMENT_MAX_CHARS; page++) {
      const { text } = await extractText(pdf, { pages: [page], mergePages: true });
      pages.push(text);
      length += text.length;
    }
    return clipText(pages.join("\n\n"), DOCUMENT_MAX_CHARS) || null;
  } catch (error) {
    throw error instanceof ValidationError ? error : new ValidationError("That PDF couldn't be read.");
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
}

export async function processAttachment(name: string, data: Buffer): Promise<Omit<AgentAttachmentData, "id">> {
  if (data.length === 0) throw new ValidationError("That file is empty.");
  if (data.length > ATTACHMENT_MAX_BYTES) throw new ValidationError(ATTACHMENT_TOO_LARGE);
  const filename = cleanFilename(name);
  const mediaType = attachmentTypeFor(filename);
  if (!mediaType) throw new ValidationError(ATTACHMENT_UNSUPPORTED);
  switch (attachmentKind(mediaType)) {
    case "image": {
      const image = await processImage(data);
      return { filename, mediaType: "image/jpeg", size: image.length, data: image, text: null };
    }
    case "pdf":
      return { filename, mediaType, size: data.length, data, text: await readPdf(data) };
    case "text":
      return { filename, mediaType, size: data.length, data, text: extractDocumentText(fileExtension(filename), data, DOCUMENT_MAX_CHARS) };
  }
}
