import "server-only";

import { del, put } from "@vercel/blob";
import { createId } from "@/server/db/scoped";
import { blobStorageConfigured, isManagedAvatarUrl } from "@/server/profile/avatar";
import { ValidationError } from "@/server/tenancy/errors";

export async function putFavoriteImage(personId: string, data: Buffer): Promise<string> {
  if (!blobStorageConfigured()) {
    throw new ValidationError("Image storage is not configured");
  }
  const blob = await put(`favorites/${personId}/${createId("img")}.webp`, data, {
    access: "public",
    contentType: "image/webp",
    addRandomSuffix: false,
  });
  return blob.url;
}

export async function deleteFavoriteImages(urls: string[]): Promise<void> {
  const managed = urls.filter((url) => isManagedAvatarUrl(url) && new URL(url).pathname.startsWith("/favorites/"));
  if (managed.length === 0 || !blobStorageConfigured()) {
    return;
  }
  try {
    await del(managed);
  } catch {
    // The saved change stands even if an old image cannot be removed.
  }
}
