import sharp from "sharp";
import { assertUploadSize, decodeBase64Image, sniffImageType } from "@/server/favorites/image";
import { downloadImage } from "@/server/favorites/image-download";
import type { PageImage } from "@/server/recipes/page-content";
import { ValidationError } from "@/server/tenancy/errors";

export type RecipeImageSource = { file: File } | { url: string } | { base64: string };

export async function readRecipeImage(source: RecipeImageSource): Promise<Buffer> {
  if ("url" in source) {
    return downloadImage(source.url);
  }
  if ("base64" in source) {
    return decodeBase64Image(source.base64);
  }
  assertUploadSize(source.file.size);
  return Buffer.from(await source.file.arrayBuffer());
}

/** Re-encodes without metadata. Source photos keep more detail so small print stays legible. */
export async function processRecipeImage(data: Buffer, kind: "source" | "dish"): Promise<Buffer> {
  if (!sniffImageType(data)) {
    throw new ValidationError("Image must be a JPEG, PNG, or WebP image");
  }
  const edge = kind === "source" ? 2000 : 1400;
  try {
    return await sharp(data, { limitInputPixels: 50_000_000, autoOrient: true })
      .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .webp({ quality: kind === "source" ? 85 : 82 })
      .toBuffer();
  } catch {
    throw new ValidationError("That image could not be read");
  }
}

const PAGE_IMAGE_BUDGET_MS = 12_000;

/** Downloads the first usable photo from a recipe page. Never throws, because the photo is optional. */
export async function downloadPageImage(candidates: PageImage[]): Promise<Buffer | null> {
  const deadline = Date.now() + PAGE_IMAGE_BUDGET_MS;
  for (const candidate of candidates) {
    if (Date.now() > deadline) {
      break;
    }
    try {
      const image = await processRecipeImage(await downloadImage(candidate.url), "dish");
      const { width = 0, height = 0 } = await sharp(image).metadata();
      const shortest = Math.min(width, height);
      // Skips tracking pixels and icons, and is stricter when the page did not name the photo.
      if (candidate.declared ? shortest >= 100 : shortest >= 250 && Math.max(width, height) / shortest <= 3) {
        return image;
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}
