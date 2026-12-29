export const AVATAR_VIEWPORT_SIZE = 256;
export const AVATAR_OUTPUT_SIZE = 512;
export const AVATAR_MIN_ZOOM = 1;
export const AVATAR_MAX_ZOOM = 3;

export type AvatarCrop = {
  zoom: number;
  offsetX: number;
  offsetY: number;
};

export function coverScale(imageWidth: number, imageHeight: number, viewport: number): number {
  if (imageWidth <= 0 || imageHeight <= 0 || viewport <= 0) {
    return 1;
  }
  return Math.max(viewport / imageWidth, viewport / imageHeight);
}

export function drawnSize(imageWidth: number, imageHeight: number, viewport: number, zoom: number) {
  const scale = coverScale(imageWidth, imageHeight, viewport) * zoom;
  return {
    width: imageWidth * scale,
    height: imageHeight * scale,
  };
}

export function clampOffset(offset: number, drawn: number, viewport: number): number {
  const max = Math.max(0, (drawn - viewport) / 2);
  const next = Math.min(max, Math.max(-max, offset));
  return next === 0 ? 0 : next;
}

export function clampCrop(
  crop: AvatarCrop,
  imageWidth: number,
  imageHeight: number,
  viewport = AVATAR_VIEWPORT_SIZE,
): AvatarCrop {
  const zoom = Math.min(AVATAR_MAX_ZOOM, Math.max(AVATAR_MIN_ZOOM, crop.zoom));
  const drawn = drawnSize(imageWidth, imageHeight, viewport, zoom);
  return {
    zoom,
    offsetX: clampOffset(crop.offsetX, drawn.width, viewport),
    offsetY: clampOffset(crop.offsetY, drawn.height, viewport),
  };
}

export function cropDrawRect(
  imageWidth: number,
  imageHeight: number,
  crop: AvatarCrop,
  viewport = AVATAR_VIEWPORT_SIZE,
  output = AVATAR_OUTPUT_SIZE,
) {
  const next = clampCrop(crop, imageWidth, imageHeight, viewport);
  const drawn = drawnSize(imageWidth, imageHeight, viewport, next.zoom);
  const ratio = output / viewport;
  return {
    x: (viewport / 2 + next.offsetX - drawn.width / 2) * ratio,
    y: (viewport / 2 + next.offsetY - drawn.height / 2) * ratio,
    width: drawn.width * ratio,
    height: drawn.height * ratio,
  };
}
