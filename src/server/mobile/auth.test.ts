import { withAgentSession, withAgentUser } from "@/server/ai/route";
import { signAccessToken } from "@/server/auth/jwt";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { authenticateProduction } from "@/server/composition";
import { mobileAuthStore } from "@/server/db/mobile-auth-records";
import { mobileAudience } from "./server";

jest.mock("../auth/session-actor", () => ({ authenticateSessionActor: jest.fn() }));
jest.mock("../db/records", () => ({
  ...jest.requireActual("../db/records"),
  confirmMembership: jest.fn(async () => true),
  findTenantIdForUser: jest.fn(async () => "t1"),
}));
jest.mock("../db/mobile-auth-records", () => ({ mobileAuthStore: { findSession: jest.fn() } }));

const issuer = "https://family.test";
const secret = "test-secret";
const request = (audience?: string) =>
  new Request(`${issuer}/api/v1/me`, {
    headers: audience
      ? { authorization: `Bearer ${signAccessToken({ sub: "u1", tenantId: "t1", grantId: "s1" }, { secret, issuer, audience, ttlSeconds: 60 })}` }
      : {},
  });

beforeEach(() => {
  process.env.AUTH_SECRET = secret;
  process.env.AUTH_URL = issuer;
  process.env.DATABASE_URL = "postgresql://localhost/test";
  jest.mocked(authenticateSessionActor).mockResolvedValue({ userId: "cookie", tenantId: "t1", method: "session" });
  jest.mocked(mobileAuthStore.findSession).mockResolvedValue({
    id: "s1", clientId: "family-expo", userId: "u1", refreshHash: "h", previousRefreshHash: null, rotatedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
  });
});

it("accepts mobile tokens on the API and never falls back to cookies", async () => {
  expect(await authenticateProduction(request(mobileAudience(issuer)))).toMatchObject({ method: "mobile", mobileSessionId: "s1" });
  expect(await authenticateProduction(request(`${issuer}/mcp`))).toBeNull();
  expect(await authenticateProduction(request())).toMatchObject({ method: "session" });
});

it("opens only opted-in agent routes to mobile tokens", async () => {
  jest.mocked(authenticateSessionActor).mockResolvedValue(null);
  const run = async (actor: { method: string }) => ({ method: actor.method });
  expect(await (await withAgentUser(request(mobileAudience(issuer)), run)).json()).toEqual({ method: "mobile" });
  expect((await withAgentUser(request(issuer), run)).status).toBe(401);
  expect((await withAgentSession(request(mobileAudience(issuer)), run)).status).toBe(401);
});
