import sharp from "sharp";
import { AVATAR_MAX_BYTES } from "@/server/profile/avatar";
import { ValidationError } from "@/server/tenancy/errors";

export const FAVORITE_IMAGE_MAX_BYTES = AVATAR_MAX_BYTES;
const OUTPUT_MAX_EDGE = 1200;
const INPUT_MAX_PIXELS = 50_000_000;

const UNSUPPORTED = "Image must be a JPEG, PNG, or WebP image";

/** Reads the format from the file signature so other decoders never see the data. */
export function sniffImageType(data: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (data.length >= 12 && data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}

export function assertUploadSize(size: number) {
  if (size <= 0) {
    throw new ValidationError("Image file is empty");
  }
  if (size > FAVORITE_IMAGE_MAX_BYTES) {
    throw new ValidationError("Image must be 2 MB or smaller");
  }
}

export function decodeBase64Image(value: string): Buffer {
  const body = value.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "").replace(/\s+/g, "");
  if (body.length > Math.ceil(FAVORITE_IMAGE_MAX_BYTES / 3) * 4) {
    throw new ValidationError("Image must be 2 MB or smaller");
  }
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(body)) {
    throw new ValidationError("Image data is not valid base64");
  }
  const data = Buffer.from(body, "base64");
  assertUploadSize(data.length);
  return data;
}

/** Re-encodes an image as WebP. Sharp drops EXIF and other metadata by default. */
export async function processFavoriteImage(data: Buffer): Promise<Buffer> {
  if (!sniffImageType(data)) {
    throw new ValidationError(UNSUPPORTED);
  }
  try {
    return await sharp(data, { limitInputPixels: INPUT_MAX_PIXELS, autoOrient: true })
      .resize({ width: OUTPUT_MAX_EDGE, height: OUTPUT_MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new ValidationError("That image could not be read");
  }
}
