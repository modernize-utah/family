import type { AiProvider } from "@/lib/ai";

/** Stays under the 4.5 MB request limit of the hosting platform. */
export const ATTACHMENT_MAX_BYTES = 4 * 1024 * 1024;
export const ATTACHMENTS_PER_MESSAGE = 5;
export const ATTACHMENTS_MAX_TOTAL_BYTES = 10 * 1024 * 1024;
export const ATTACHMENTS_TOO_LARGE = "Attachments in one message can total up to 10 MB.";
export const ATTACHMENT_TOO_LARGE = "Files must be 4 MB or smaller.";

export type AttachmentKind = "image" | "pdf" | "text";

const OOXML = "application/vnd.openxmlformats-officedocument";
const ODF = "application/vnd.oasis.opendocument";

/** Accepted file extensions and the media type each is stored as. */
export const ATTACHMENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  bmp: "image/bmp",
  tif: "image/tiff",
  tiff: "image/tiff",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: `${OOXML}.wordprocessingml.document`,
  xlsx: `${OOXML}.spreadsheetml.sheet`,
  pptx: `${OOXML}.presentationml.presentation`,
  odt: `${ODF}.text`,
  ods: `${ODF}.spreadsheet`,
  odp: `${ODF}.presentation`,
  rtf: "application/rtf",
  txt: "text/plain",
  text: "text/plain",
  log: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  json: "application/json",
  xml: "application/xml",
  yaml: "application/yaml",
  yml: "application/yaml",
  html: "text/html",
  htm: "text/html",
  ics: "text/calendar",
};

export const ATTACHMENT_ACCEPT = Object.keys(ATTACHMENT_TYPES)
  .map((extension) => `.${extension}`)
  .join(",");

export const ATTACHMENT_UNSUPPORTED =
  "That file type isn't supported. Attach an image, PDF, Word, Excel, PowerPoint, or text file.";

export function fileExtension(filename: string) {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : "";
}

export function attachmentTypeFor(filename: string): string | null {
  const extension = fileExtension(filename);
  return Object.hasOwn(ATTACHMENT_TYPES, extension) ? ATTACHMENT_TYPES[extension] : null;
}

/** Images and PDFs go to the model as files. Every other document is sent as its extracted text. */
export function attachmentKind(mediaType: string): AttachmentKind {
  return mediaType.startsWith("image/") ? "image" : mediaType === "application/pdf" ? "pdf" : "text";
}

type Clipboard = Pick<DataTransfer, "files" | "items" | "getData">;

/** Clipboard images can arrive without an extension, which is how attachments are recognized. */
function withImageExtension(file: File): File {
  if (attachmentTypeFor(file.name) || attachmentKind(file.type) !== "image") return file;
  const extension = Object.keys(ATTACHMENT_TYPES).find((key) => ATTACHMENT_TYPES[key] === file.type);
  return extension ? new File([file], `${file.name || "image"}.${extension}`, { type: file.type }) : file;
}

const isImageFile = (file: File) => attachmentKind(attachmentTypeFor(file.name) ?? file.type) === "image";

/** Whether copied HTML holds pictures and no readable text. */
function htmlIsOnlyImages(html: string) {
  const body = html.replace(/<!--[\s\S]*?-->|<(head|style|script|title)\b[\s\S]*?<\/\1>/gi, "");
  return /<img\b/i.test(body) && !body.replace(/<[^>]*>|&nbsp;|&#160;/gi, "").trim();
}

/** The files to attach from a paste, or none when the paste should stay text. */
export function pastedFiles(clipboard: Clipboard): File[] {
  let files = [...(clipboard.files ?? [])];
  if (!files.length) {
    files = [...(clipboard.items ?? [])].flatMap((item) => (item.kind === "file" ? (item.getAsFile() ?? []) : []));
  }
  if (!files.length) return [];
  const text = clipboard.getData("text/plain").trim().normalize();
  if (text) {
    // Copying a file or picture can also put its name or address on the clipboard.
    const names = new Set(files.map((file) => file.name.normalize()));
    const onlyNames = text.split(/[\r\n]+/).every((line) => names.has(line.trim()));
    const onlyLink = /^(https?|file|data|blob):\S*$/i.test(text);
    // Copying from a document or spreadsheet can put both its text and a picture of it on the clipboard.
    const picture = files.every(isImageFile) && (onlyLink || htmlIsOnlyImages(clipboard.getData("text/html")));
    if (!onlyNames && !picture) return [];
  }
  return files.map(withImageExtension);
}

export type AgentAttachment = { id: string; filename: string; mediaType: string; size: number; url: string };

const ATTACHMENT_PATH = "/api/agent/attachments/";
export const attachmentUrl = (id: string) => `${ATTACHMENT_PATH}${id}`;
export function attachmentIdFromUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.startsWith(ATTACHMENT_PATH)) return null;
  const id = url.slice(ATTACHMENT_PATH.length);
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

/** What a model can read directly. */
export type AiInputs = { readsImages: boolean; readsDocuments: boolean };

/** Used until a model's published inputs are known. */
function assumedModalities(provider: AiProvider, modelId: string): string[] {
  const both = ["text", "image", "pdf"];
  switch (provider) {
    case "anthropic":
      return both;
    case "google":
      return modelId.startsWith("gemini") ? both : ["text"];
    case "openai":
      return /^(gpt-(4o|4\.1|[5-9]|[1-9]\d)|o[34])/.test(modelId) ? both : ["text"];
    case "xai":
      return /^grok-([4-9]|[1-9]\d)/.test(modelId) ? ["text", "image"] : ["text"];
    case "openrouter":
      return ["text"];
  }
}

export function modelInputs(provider: AiProvider, modelId: string, modalities: string[]): AiInputs {
  const known = modalities.length ? modalities : assumedModalities(provider, modelId);
  const readsImages = known.includes("image");
  // These providers accept PDFs on every model that reads images, though catalogs list it unevenly.
  const pdfWithImages = provider === "openai" || provider === "anthropic" || (provider === "google" && modelId.startsWith("gemini"));
  // xAI takes PDFs only through stored uploads, which the app does not use.
  const readsDocuments = provider !== "xai" && (known.includes("pdf") || (pdfWithImages && readsImages));
  return { readsImages, readsDocuments };
}

type Candidate = AiInputs & { id: string; provider: AiProvider; isDefault?: boolean };

const readsBoth = (model: AiInputs) => model.readsImages && model.readsDocuments;
const readsAll = (model: AiInputs, kinds: AttachmentKind[]) =>
  kinds.every((kind) => (kind === "image" ? model.readsImages : kind === "pdf" ? model.readsDocuments : true));

function pick<T extends Candidate>(models: T[], current: T, fits: (model: T) => boolean): T | null {
  if (fits(current)) return current;
  const options = models.filter(fits);
  const same = options.filter((model) => model.provider === current.provider);
  const preferred = (list: T[]) => list.find((model) => model.isDefault) ?? list[0];
  return preferred(same) ?? preferred(options) ?? null;
}

/**
 * The model to use for a chat with these attachments. Prefers one that reads both images and documents,
 * then one that reads everything attached. Returns null when no model can.
 */
export function modelForAttachments<T extends Candidate>(models: T[], current: T, kinds: AttachmentKind[]): T | null {
  if (kinds.length === 0) return current;
  return (
    pick(models, current, readsBoth) ??
    pick(models, current, (model) => readsAll(model, kinds)) ??
    // With no model that opens PDFs, their extracted text is sent instead.
    pick(models, current, (model) => readsAll(model, kinds.filter((kind) => kind !== "pdf")))
  );
}

/** Whether `model` is an acceptable choice for a chat with these attachments. */
export function modelFitsAttachments<T extends Candidate>(models: T[], model: T, kinds: AttachmentKind[]) {
  return modelForAttachments(models, model, kinds)?.id === model.id;
}

export const NO_ATTACHMENT_MODEL = "None of the available models can read images.";
