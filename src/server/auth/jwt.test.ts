import { signAccessToken, verifyAccessToken } from "@/server/auth/jwt";

const secret = "test-secret-value-with-enough-length";
const issuer = "http://localhost:3000";

describe("access tokens", () => {
  it("round-trips a signed JWT", () => {
    const token = signAccessToken(
      { sub: "user_123456", tenantId: "tenant_acme" },
      { secret, issuer, audience: issuer, ttlSeconds: 60, now: new Date("2026-12-23T00:00:00.000Z") },
    );
    expect(
      verifyAccessToken(token, secret, {
        issuer,
        audience: issuer,
        now: new Date("2026-12-23T00:00:30.000Z"),
      }),
    ).toEqual({ sub: "user_123456", tenantId: "tenant_acme" });
  });

  it("rejects an expired or tampered token", () => {
    const token = signAccessToken(
      { sub: "user_123456", tenantId: "tenant_acme" },
      { secret, issuer, audience: issuer, ttlSeconds: 60, now: new Date("2026-12-23T00:00:00.000Z") },
    );
    expect(
      verifyAccessToken(token, secret, {
        issuer,
        audience: issuer,
        now: new Date("2026-12-23T00:02:00.000Z"),
      }),
    ).toBeNull();
    expect(
      verifyAccessToken(`${token}x`, secret, { issuer, audience: issuer }),
    ).toBeNull();
  });
});
