import { ValidationError } from "@/server/tenancy/errors";

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type AvatarContentType = (typeof AVATAR_CONTENT_TYPES)[number];

const EXTENSIONS: Record<AvatarContentType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function isAvatarContentType(value: string): value is AvatarContentType {
  return (AVATAR_CONTENT_TYPES as readonly string[]).includes(value);
}

export function avatarExtension(contentType: AvatarContentType): string {
  return EXTENSIONS[contentType];
}

export function validateAvatarFile(file: { type: string; size: number }): AvatarContentType {
  if (!isAvatarContentType(file.type)) {
    throw new ValidationError("Photo must be a JPEG, PNG, or WebP image");
  }
  if (file.size <= 0) {
    throw new ValidationError("Photo file is empty");
  }
  if (file.size > AVATAR_MAX_BYTES) {
    throw new ValidationError("Photo must be 2 MB or smaller");
  }
  return file.type;
}

export function isManagedAvatarUrl(url: string | null | undefined): boolean {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.endsWith(".public.blob.vercel-storage.com");
  } catch {
    return false;
  }
}

export function blobStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}
