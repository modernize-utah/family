import { ValidationError } from "@/server/tenancy/errors";
import { isManagedAvatarUrl, validateAvatarFile } from "@/server/profile/avatar";

describe("avatar upload validation", () => {
  it("accepts a small JPEG", () => {
    expect(validateAvatarFile({ type: "image/jpeg", size: 1200 })).toBe("image/jpeg");
  });

  it("rejects unsupported types and oversized files", () => {
    expect(() => validateAvatarFile({ type: "image/gif", size: 1200 })).toThrow(ValidationError);
    expect(() => validateAvatarFile({ type: "image/png", size: 3 * 1024 * 1024 })).toThrow(ValidationError);
  });

  it("only treats public Vercel Blob URLs as managed avatars", () => {
    expect(isManagedAvatarUrl("https://example.public.blob.vercel-storage.com/avatars/user/photo.jpg")).toBe(true);
    expect(isManagedAvatarUrl("https://mu-auth.org/avatar.png")).toBe(false);
    expect(isManagedAvatarUrl(null)).toBe(false);
  });
});
