import { createPkcePair, readGoogleOAuthCookie, signGoogleOAuthCookie } from "@/server/calendar/google-oauth";

describe("google calendar oauth helpers", () => {
  const originalSecret = process.env.AUTH_SECRET;

  beforeAll(() => {
    process.env.AUTH_SECRET = "test-auth-secret-for-google-oauth";
  });

  afterAll(() => {
    process.env.AUTH_SECRET = originalSecret;
  });

  it("round-trips a signed oauth cookie", () => {
    const pkce = createPkcePair();
    const cookie = signGoogleOAuthCookie({
      state: pkce.state,
      verifier: pkce.verifier,
      userId: "user_1",
      personId: "person_1",
      familyId: "family_1",
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    expect(readGoogleOAuthCookie(cookie)).toMatchObject({
      state: pkce.state,
      userId: "user_1",
      familyId: "family_1",
    });
  });

  it("rejects a tampered oauth cookie", () => {
    const cookie = signGoogleOAuthCookie({
      state: "abc",
      verifier: "verifier",
      userId: "user_1",
      personId: "person_1",
      familyId: "family_1",
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    expect(readGoogleOAuthCookie(`${cookie}x`)).toBeNull();
  });
});
