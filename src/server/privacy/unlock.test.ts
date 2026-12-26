import { createUnlockGrant, readUnlockGrant, unlockCookie } from "@/server/privacy/unlock";
import { UNLOCK_COOKIE } from "@/server/privacy/constants";

describe("unlock grants", () => {
  const previous = process.env.AUTH_SECRET;

  beforeAll(() => {
    process.env.AUTH_SECRET = "test-auth-secret-for-unlock";
  });

  afterAll(() => {
    process.env.AUTH_SECRET = previous;
  });

  it("accepts a signed grant for the same user and person", () => {
    const grant = createUnlockGrant("user_1", "person_1");
    const cookie = `${UNLOCK_COOKIE}=${grant}`;
    expect(readUnlockGrant(cookie, "user_1", "person_1")).toBe(true);
    expect(readUnlockGrant(cookie, "user_1", "person_2")).toBe(false);
  });

  it("clears the cookie on lock", () => {
    expect(unlockCookie(null)).toContain("Max-Age=0");
  });
});
