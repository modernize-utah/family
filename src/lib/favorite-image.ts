export const FAVORITE_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_EDGE = 1200;

function encode(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
}

/** Shrinks an image in the browser so large phone photos fit the upload limit. */
export async function shrinkFavoriteImage(file: File, maxEdge = MAX_EDGE): Promise<Blob> {
  if (!FAVORITE_IMAGE_ACCEPT.split(",").includes(file.type)) {
    throw new Error("Image must be a JPEG, PNG, or WebP image");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That image could not be read");
  }
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("That image could not be read");
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let blob = await encode(canvas, "image/webp");
    if (blob?.type !== "image/webp") {
      // Browsers without WebP encoding fall back to JPEG on a white background.
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      blob = await encode(canvas, "image/jpeg");
    }
    if (!blob) {
      throw new Error("That image could not be read");
    }
    return blob;
  } finally {
    bitmap.close();
  }
}
