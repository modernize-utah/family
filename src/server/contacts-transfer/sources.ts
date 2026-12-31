import { looksLikeGedcom, parseGedcom } from "@/lib/contacts/gedcom";
import { parseCsv } from "@/lib/contacts/spreadsheet";
import { DRAFT_MAX_PEOPLE, IMPORT_MAX_BYTES, type ImportSource, type RawContact, type SheetData, type TreeLink } from "@/lib/contacts/types";
import { looksLikeVcard, parseVcards } from "@/lib/contacts/vcard";
import { decodeText, readXlsxSheets } from "@/server/ai/document-text";
import { CONTACT_AI_MAX_CHARS, type ContactExtractionInput } from "@/server/contacts-transfer/extractor";
import { ValidationError } from "@/server/tenancy/errors";

export type Upload = { name: string; data: Buffer };
export type ParsedSource = { source: ImportSource; contacts: RawContact[]; links?: TreeLink[]; sheets?: SheetData[]; warnings?: string[] };

export function checkUpload(file: Upload) {
  if (!file.data.length) throw new ValidationError("That file is empty");
  if (file.data.length > IMPORT_MAX_BYTES) throw new ValidationError("That file is too large. The limit is 4 MB.");
}

const extension = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";

export function parseContactText(content: string, format?: string): ParsedSource {
  if (content.length > IMPORT_MAX_BYTES) throw new ValidationError("That content is too large");
  const kind = format || (looksLikeVcard(content) ? "vcard" : looksLikeGedcom(content) ? "gedcom" : "csv");
  if (kind === "vcard") {
    const { contacts, skipped } = parseVcards(content);
    return { source: "vcard", contacts, warnings: skipped ? [`${skipped} group or company cards were left out.`] : [] };
  }
  if (kind === "gedcom") {
    if (!looksLikeGedcom(content)) throw new ValidationError("That doesn't look like a GEDCOM file");
    return { source: "gedcom", ...parseGedcom(content) };
  }
  if (kind === "csv") return { source: "spreadsheet", contacts: [], sheets: [{ name: "CSV", rows: parseCsv(content, DRAFT_MAX_PEOPLE + 1) }] };
  throw new ValidationError("Choose vcard, csv, or gedcom");
}

export function parseContactFile(file: Upload): ParsedSource {
  checkUpload(file);
  const ext = extension(file.name);
  if (ext === "xlsx") {
    return { source: "spreadsheet", contacts: [], sheets: readXlsxSheets(file.data, 3_000_000, DRAFT_MAX_PEOPLE + 1).slice(0, 20) };
  }
  if (ext === "xls") throw new ValidationError("Save this workbook as .xlsx or .csv and try again");
  const content = decodeText(file.data);
  if (ext === "vcf" || ext === "vcard") return parseContactText(content, "vcard");
  if (ext === "ged" || ext === "gedcom") return parseContactText(content, "gedcom");
  if (ext === "csv" || ext === "tsv") return parseContactText(content, "csv");
  if (looksLikeVcard(content) || looksLikeGedcom(content)) return parseContactText(content);
  throw new ValidationError("Choose a .vcf, .csv, .xlsx, or .ged file");
}

export async function prepareExtraction(input: { text?: string; files?: Upload[] }): Promise<ContactExtractionInput> {
  const text = input.text?.trim() ?? "";
  const files = input.files ?? [];
  if (text && files.length) throw new ValidationError("Send text or files, one at a time");
  if (text) {
    if (text.length > CONTACT_AI_MAX_CHARS) throw new ValidationError("That text is too long. Try a shorter section.");
    return { text };
  }
  if (!files.length) throw new ValidationError("Paste some text or choose a file");
  if (files.length > 5) throw new ValidationError("Choose up to 5 images at a time");
  if (files.reduce((sum, f) => sum + f.data.length, 0) > IMPORT_MAX_BYTES) throw new ValidationError("Those files are too large. The limit is 4 MB.");
  files.forEach(checkUpload);
  const { processImage, readPdf } = await import("@/server/ai/attachment-processing");
  const pdfs = files.filter((f) => extension(f.name) === "pdf");
  if (pdfs.length) {
    if (files.length > 1) throw new ValidationError("Choose one PDF at a time");
    const layer = (await readPdf(pdfs[0].data)) ?? "";
    // A PDF with almost no text layer is a scan, so the model reads the pages themselves.
    if (layer.trim().length >= 40) return { text: layer.slice(0, CONTACT_AI_MAX_CHARS) };
    return { files: [{ mediaType: "application/pdf", data: pdfs[0].data }] };
  }
  const images = [];
  for (const file of files) images.push({ mediaType: "image/jpeg", data: await processImage(file.data) });
  return { files: images };
}
