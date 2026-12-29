import { createHash } from "node:crypto";
import type { Actor } from "@/server/auth/actor";
import { signAccessToken, verifyAccessToken } from "@/server/auth/jwt";
import { authenticateMcpRequest, signAgentToken } from "@/server/auth/mcp-auth";
import { createOAuthServer, validRedirectUri, type OAuthClient, type OAuthCode, type OAuthGrant, type OAuthStore } from "@/server/oauth/server";

const origin = "https://family.test";
const secret = "test-secret";
const verifier = "v".repeat(50);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const redirectUri = "https://agent.test/cb";

function setup() {
  const clients = new Map<string, OAuthClient>();
  const codes = new Map<string, OAuthCode>();
  const grants = new Map<string, OAuthGrant>();
  let clock = new Date("2026-12-29T12:00:00Z");
  const store: OAuthStore = {
    createClient: async (c) => {
      const client = { id: `c${clients.size}`, ...c };
      clients.set(client.id, client);
      return client;
    },
    countClientsSince: async () => clients.size,
    findClient: async (id) => clients.get(id) ?? null,
    saveCode: async (code) => void codes.set(code.hash, code),
    takeCode: async (hash) => {
      const code = codes.get(hash) ?? null;
      codes.delete(hash);
      return code;
    },
    createGrant: async (g) => {
      const grant = { ...g, id: `g${grants.size}`, previousRefreshHash: null, revokedAt: null, createdAt: clock };
      grants.set(grant.id, grant);
      return grant;
    },
    findGrant: async (id) => grants.get(id) ?? null,
    findGrantByRefresh: async (hash) => [...grants.values()].find((g) => g.refreshHash === hash || g.previousRefreshHash === hash) ?? null,
    rotateGrant: async (id, from, to, expiresAt) => {
      const grant = grants.get(id)!;
      if (grant.refreshHash !== from) return false;
      grants.set(id, { ...grant, refreshHash: to, previousRefreshHash: from, expiresAt });
      return true;
    },
    revokeGrant: async (id, userId) => {
      const grant = grants.get(id);
      if (!grant || (userId && grant.userId !== userId)) return false;
      grants.set(id, { ...grant, revokedAt: clock });
      return true;
    },
    listGrants: async (userId) => [...grants.values()].filter((g) => g.userId === userId).map((g) => ({ ...g, clientName: "Agent" })),
  };
  const server = createOAuthServer({ store, origin, secret, tenantFor: async () => "t1", now: () => clock });
  return { server, grants, advance: (ms: number) => void (clock = new Date(clock.getTime() + ms)) };
}

async function authorized(server: ReturnType<typeof setup>["server"]) {
  const { client_id } = await server.register({ client_name: "Agent", redirect_uris: [redirectUri] });
  const params = new URLSearchParams({ client_id, redirect_uri: redirectUri, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "s1", resource: `${origin}/mcp` });
  const check = await server.check(params);
  if (!check.ok) throw new Error(check.error);
  const back = new URL(await server.approve(check.request, "u1"));
  expect(back.searchParams.get("state")).toBe("s1");
  const exchange = (extra: Record<string, string> = {}) =>
    server.token(new URLSearchParams({ grant_type: "authorization_code", client_id, code: back.searchParams.get("code")!, code_verifier: verifier, redirect_uri: redirectUri, ...extra }));
  return { client_id, params, exchange };
}

const bearer = (token: string) => new Request(`${origin}/mcp`, { headers: { authorization: `Bearer ${token}` } });

function authDeps(server: ReturnType<typeof setup>["server"]) {
  return {
    secret,
    issuer: origin,
    findApiKey: async () => ({ tenantId: "t1", userId: "u1" }),
    verifyJwt: async (token: string) => {
      const claims = verifyAccessToken(token, secret, { issuer: origin, audience: origin });
      return claims && { userId: claims.sub, tenantId: claims.tenantId };
    },
    confirmMembership: async () => true,
    verifyOAuth: server.authenticate,
    applyProxy: async (actor: Actor, personId: string) =>
      personId === "kid" ? { ...actor, signedInUserId: actor.userId, actingPersonId: "kid" } : null,
  };
}

it("completes the OAuth flow with tokens scoped to /mcp", async () => {
  const { server, grants } = setup();
  const { exchange } = await authorized(server);
  const tokens = await exchange();
  await expect(exchange()).rejects.toThrow("invalid or expired");
  expect(await authenticateMcpRequest(bearer(tokens.access_token), authDeps(server))).toEqual({ userId: "u1", tenantId: "t1", method: "oauth" });
  expect(verifyAccessToken(tokens.access_token, secret, { issuer: origin, audience: origin, now: new Date("2026-12-29T12:00:00Z") })).toBeNull();
  expect(JSON.stringify([...grants.values()])).not.toContain(tokens.refresh_token);
});

it("rotates refresh tokens and revokes on reuse", async () => {
  const { server } = setup();
  const { client_id, exchange } = await authorized(server);
  const first = await exchange();
  const refresh = (token: string) => server.token(new URLSearchParams({ grant_type: "refresh_token", client_id, refresh_token: token }));
  const second = await refresh(first.refresh_token);
  expect(second.refresh_token).not.toBe(first.refresh_token);
  await expect(refresh(first.refresh_token)).rejects.toThrow("already used");
  expect(await server.authenticate(second.access_token)).toBeNull();
});

it("enforces PKCE, redirects, and expiry", async () => {
  const { server, advance } = setup();
  const a = await authorized(server);
  await expect(a.exchange({ code_verifier: "w".repeat(50) })).rejects.toThrow("PKCE");
  const noPkce = new URLSearchParams(a.params);
  noPkce.delete("code_challenge");
  expect((await server.check(noPkce)).ok).toBe(false);
  const evil = new URLSearchParams(a.params);
  evil.set("redirect_uri", "https://evil.test/cb");
  expect(await server.check(evil)).toMatchObject({ ok: false, redirect: null });
  const b = await authorized(server);
  const tokens = await b.exchange();
  advance(16 * 60_000);
  expect(await server.authenticate(tokens.access_token)).toBeNull();
  expect(["javascript:alert(1)", "http://example.com/cb", "data:text/html,x"].some(validRedirectUri)).toBe(false);
  expect(validRedirectUri("http://127.0.0.1:5000/cb")).toBe(true);
});

it("lets the owner disconnect an agent", async () => {
  const { server } = setup();
  const tokens = await (await authorized(server)).exchange();
  const [connection] = await server.connections("u1");
  expect(await server.disconnect("u2", connection.id)).toBe(false);
  expect(await server.disconnect("u1", connection.id)).toBe(true);
  expect(await server.authenticate(tokens.access_token)).toBeNull();
  expect(server.challenge(false)).toContain(`resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`);
});

it("accepts API keys and JWTs and ignores cookies", async () => {
  const deps = authDeps(setup().server);
  expect((await authenticateMcpRequest(bearer("wak_abc"), deps))?.method).toBe("api-key");
  const jwt = signAccessToken({ sub: "u1", tenantId: "t1" }, { secret, issuer: origin, audience: origin, ttlSeconds: 60 });
  expect((await authenticateMcpRequest(bearer(jwt), deps))?.method).toBe("jwt");
  expect(await authenticateMcpRequest(new Request(origin, { headers: { cookie: "authjs.session-token=x" } }), deps)).toBeNull();
  expect(await authenticateMcpRequest(bearer("a.b.c"), deps)).toBeNull();
});

it("revalidates the switched member in agent tokens", async () => {
  const deps = authDeps(setup().server);
  const mint = (actingPersonId: string) =>
    signAgentToken({ tenantId: "t9", userId: "u9", method: "session", signedInUserId: "u1", actingPersonId }, { secret, issuer: origin, signedInTenantId: "t1" });
  expect(await authenticateMcpRequest(bearer(mint("kid")), deps)).toMatchObject({ signedInUserId: "u1", actingPersonId: "kid", method: "jwt" });
  expect(await authenticateMcpRequest(bearer(mint("stranger")), deps)).toBeNull();
});
