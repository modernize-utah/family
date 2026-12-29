import sharp from "sharp";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TOO_LARGE, ATTACHMENT_UNSUPPORTED, attachmentKind, attachmentTypeFor, fileExtension } from "@/lib/agent-attachments";
import { openZip } from "@/server/ai/document-text";
import { sniffImageType } from "@/server/favorites/image";
import { ValidationError } from "@/server/tenancy/errors";

export type ProcessedMessageAttachment = {
  filename: string;
  mediaType: string;
  size: number;
  width: number | null;
  height: number | null;
  data: Buffer;
};

const IMAGE_MAX_EDGE = 2400;
const IMAGE_UNREADABLE = "That image couldn't be read. Try a JPEG or PNG.";
const DOCUMENT_UNREADABLE = "That document couldn't be read.";

function cleanFilename(name: string) {
  const base = (name.split(/[\\/]/).pop() ?? "").replace(/[\x00-\x1f\x7f"<>\u202a-\u202e\u2066-\u2069]/g, "").trim();
  if (base.length <= 120) return base || "file";
  return `${base.slice(0, 100)}.${fileExtension(base).slice(0, 10)}`;
}

const withExtension = (filename: string, extension: string) => `${filename.slice(0, filename.lastIndexOf(".")) || "image"}.${extension}`;

/** Re-encodes images, which drops location and other metadata. */
async function processImage(filename: string, data: Buffer): Promise<ProcessedMessageAttachment> {
  const head = data.toString("latin1", 0, 12);
  const gif = head.startsWith("GIF87a") || head.startsWith("GIF89a");
  const known = sniffImageType(data) || gif || head.startsWith("II*\0") || head.startsWith("MM\0*") || /^ftyp(avif|avis)$/.test(head.slice(4));
  if (!known) throw new ValidationError(IMAGE_UNREADABLE);
  try {
    const options = { limitInputPixels: 50_000_000 };
    const meta = await sharp(data, options).metadata();
    const resize = { width: IMAGE_MAX_EDGE, height: IMAGE_MAX_EDGE, fit: "inside", withoutEnlargement: true } as const;
    const done = (out: Buffer, mediaType: string, extension: string, width: number, height: number) => ({
      filename: withExtension(filename, extension),
      mediaType,
      size: out.length,
      width,
      height,
      data: out,
    });
    if ((meta.pages ?? 1) > 1 && (meta.format === "gif" || meta.format === "webp")) {
      // An animation too large to keep is sent as its first frame.
      const animated = await sharp(data, { ...options, animated: true })
        .resize(resize)
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true })
        .catch(() => null);
      if (animated && animated.data.length <= ATTACHMENT_MAX_BYTES) {
        return done(animated.data, "image/webp", "webp", animated.info.width, animated.info.pageHeight ?? animated.info.height);
      }
    }
    const image = sharp(data, { ...options, autoOrient: true }).resize(resize);
    if (meta.hasAlpha) {
      const { data: out, info } = await image.webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
      return done(out, "image/webp", "webp", info.width, info.height);
    }
    const { data: out, info } = await image.jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
    return done(out, "image/jpeg", "jpg", info.width, info.height);
  } catch {
    throw new ValidationError(IMAGE_UNREADABLE);
  }
}

const isOle = (data: Buffer) => data.length >= 512 && data.readUInt32BE(0) === 0xd0cf11e0 && data.readUInt32BE(4) === 0xa1b11ae1;
const isRtf = (data: Buffer) => data.toString("latin1", 0, 5) === "{\\rtf";
const isZip = (data: Buffer) => data.length >= 4 && data.readUInt32LE(0) === 0x04034b50;
const zipHas = (data: Buffer, entry: string) => isZip(data) && openZip(data).has(entry);

const OFFICE_ENTRIES: Record<string, string> = { docx: "word/document.xml", xlsx: "xl/workbook.xml", pptx: "ppt/presentation.xml" };

function looksLikeDocument(extension: string, data: Buffer): boolean {
  switch (extension) {
    case "pdf":
      return data.subarray(0, 1024).includes("%PDF-");
    case "doc":
      return isOle(data) || isRtf(data) || zipHas(data, "word/document.xml");
    case "docx":
    case "xlsx":
    case "pptx":
      // Office wraps password-protected files in the older container format.
      return isOle(data) || zipHas(data, OFFICE_ENTRIES[extension]!);
    case "odt":
    case "ods":
    case "odp":
      return zipHas(data, "content.xml");
    case "rtf":
      return isRtf(data);
    default: {
      const utf16 = (data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff);
      return utf16 || !data.subarray(0, 8000).includes(0);
    }
  }
}

export async function processMessageAttachment(name: string, data: Buffer): Promise<ProcessedMessageAttachment> {
  if (data.length === 0) throw new ValidationError("That file is empty.");
  if (data.length > ATTACHMENT_MAX_BYTES) throw new ValidationError(ATTACHMENT_TOO_LARGE);
  const filename = cleanFilename(name);
  const mediaType = attachmentTypeFor(filename);
  if (!mediaType) throw new ValidationError(ATTACHMENT_UNSUPPORTED);
  if (attachmentKind(mediaType) === "image") return processImage(filename, data);
  if (!looksLikeDocument(fileExtension(filename), data)) throw new ValidationError(DOCUMENT_UNREADABLE);
  return { filename, mediaType, size: data.length, width: null, height: null, data };
}

/** Serves a stored file. Only images and PDFs open in the browser; everything else downloads. */
export function messageAttachmentResponse(file: { filename: string; mediaType: string; data: Buffer }): Response {
  const kind = attachmentKind(file.mediaType);
  const name = encodeURIComponent(file.filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mediaType,
      "Content-Length": String(file.data.length),
      "Content-Disposition": `${kind === "text" ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Browsers refuse to show PDFs under a sandbox policy.
      ...(kind === "pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; sandbox" }),
    },
  });
}
