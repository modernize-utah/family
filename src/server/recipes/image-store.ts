import "server-only";

import { del, list, put } from "@vercel/blob";
import { createId } from "@/server/db/scoped";
import { blobStorageConfigured, isManagedAvatarUrl } from "@/server/profile/avatar";
import { ValidationError } from "@/server/tenancy/errors";

const TEMP = "recipe-imports";
const KEPT = "recipes";

async function store(path: string, data: Buffer, temporary: boolean) {
  if (!blobStorageConfigured()) {
    throw new ValidationError("Image storage is not configured");
  }
  const blob = await put(`${path}/${createId("img")}.webp`, data, {
    access: "public",
    contentType: "image/webp",
    addRandomSuffix: false,
    ...(temporary ? { ttlDays: 1 } : {}),
  });
  return blob.url;
}

function managed(url: string, prefix: string) {
  return isManagedAvatarUrl(url) && new URL(url).pathname.startsWith(`/${prefix}/`);
}

/** Temporary photos expire on their own if the import is abandoned. */
export function putTemporaryImage(folder: string, data: Buffer) {
  return store(`${TEMP}/${folder}`, data, true);
}

export function putRecipeImage(familyId: string, data: Buffer) {
  return store(`${KEPT}/${familyId}`, data, false);
}

export async function listTemporaryImages(folder: string): Promise<string[]> {
  if (!blobStorageConfigured()) {
    throw new ValidationError("Image storage is not configured");
  }
  const { blobs } = await list({ prefix: `${TEMP}/${folder}/`, limit: 20 });
  return blobs
    .sort((a, b) => new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime())
    .map((blob) => blob.url);
}

export async function readTemporaryImage(url: string): Promise<Buffer> {
  if (!managed(url, TEMP)) {
    throw new ValidationError("That import is not valid");
  }
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    throw new ValidationError("This import has expired. Import the recipe again.");
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function deleteRecipeImages(urls: string[]): Promise<void> {
  const targets = urls.filter((url) => managed(url, KEPT) || managed(url, TEMP));
  if (targets.length === 0 || !blobStorageConfigured()) {
    return;
  }
  try {
    await del(targets);
  } catch {
    // The saved change stands even if an old image cannot be removed.
  }
}

/** Copies temporary photos to permanent storage. */
export async function keepTemporaryImages(familyId: string, urls: string[]): Promise<string[]> {
  const kept: string[] = [];
  try {
    for (const url of urls) {
      kept.push(await putRecipeImage(familyId, await readTemporaryImage(url)));
    }
    return kept;
  } catch (error) {
    await deleteRecipeImages(kept);
    throw error;
  }
}
