import "server-only";

import { del, put } from "@vercel/blob";
import { createId } from "@/server/db/scoped";
import { ValidationError } from "@/server/tenancy/errors";
import {
  avatarExtension,
  blobStorageConfigured,
  isManagedAvatarUrl,
  type AvatarContentType,
} from "@/server/profile/avatar";

export async function putAvatarBlob(userId: string, file: Blob, contentType: AvatarContentType): Promise<string> {
  if (!blobStorageConfigured()) {
    throw new ValidationError("Photo storage is not configured");
  }
  const pathname = `avatars/${userId}/${createId("avatar")}.${avatarExtension(contentType)}`;
  const blob = await put(pathname, file, {
    access: "public",
    contentType,
    addRandomSuffix: false,
  });
  return blob.url;
}

export async function deleteAvatarBlob(url: string | null | undefined): Promise<void> {
  if (!isManagedAvatarUrl(url) || !blobStorageConfigured()) {
    return;
  }
  try {
    await del(url as string);
  } catch {
    // Replacing a photo should still succeed if the previous blob is already gone.
  }
}
