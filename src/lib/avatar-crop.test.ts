import {
  AVATAR_OUTPUT_SIZE,
  AVATAR_VIEWPORT_SIZE,
  clampCrop,
  coverScale,
  cropDrawRect,
  drawnSize,
} from "@/lib/avatar-crop";

describe("avatar crop", () => {
  it("covers a landscape photo in the circle", () => {
    expect(coverScale(800, 400, AVATAR_VIEWPORT_SIZE)).toBe(AVATAR_VIEWPORT_SIZE / 400);
    const drawn = drawnSize(800, 400, AVATAR_VIEWPORT_SIZE, 1);
    expect(drawn.height).toBe(AVATAR_VIEWPORT_SIZE);
    expect(drawn.width).toBe(AVATAR_VIEWPORT_SIZE * 2);
  });

  it("clamps shift so the photo still fills the circle", () => {
    const crop = clampCrop({ zoom: 1, offsetX: 400, offsetY: -400 }, 800, 400);
    expect(crop.offsetX).toBe(AVATAR_VIEWPORT_SIZE / 2);
    expect(crop.offsetY).toBe(0);
  });

  it("maps the visible circle onto the output square", () => {
    const rect = cropDrawRect(800, 400, { zoom: 1, offsetX: 0, offsetY: 0 });
    expect(rect.height).toBe(AVATAR_OUTPUT_SIZE);
    expect(rect.width).toBe(AVATAR_OUTPUT_SIZE * 2);
    expect(rect.x).toBe(-AVATAR_OUTPUT_SIZE / 2);
    expect(rect.y).toBe(0);
  });
});
