import { createHash, randomBytes } from "node:crypto";
import { createApiClient } from "@family/core/api";
import {
  APP_REDIRECT_URI,
  CAPACITOR_CLIENT_ID,
  createTokenSession,
  EXPO_CLIENT_ID,
  finishSignIn,
  linkRedirectUri,
  startSignIn,
  type CryptoProvider,
  type MobileClientId,
} from "@family/mobile-auth";
import { authenticateRequest } from "@/server/auth/authenticate";
import { signAccessToken, verifyAccessToken } from "@/server/auth/jwt";
import { OAuthError } from "@/server/oauth/server";
import { createMobileAuthServer, REFRESH_GRACE_MS, type MobileAuthCode, type MobileAuthStore, type MobileSession } from "./server";

const issuer = "https://family.test";
const secret = "test-secret";
const crypto: CryptoProvider = {
  randomBytes: (n) => new Uint8Array(randomBytes(n)),
  sha256: async (input) => new Uint8Array(createHash("sha256").update(input).digest()),
};

function memoryStore(): MobileAuthStore {
  const codes = new Map<string, MobileAuthCode>();
  const sessions = new Map<string, MobileSession>();
  let id = 0;
  return {
    saveCode: async (code) => void codes.set(code.hash, code),
    takeCode: async (hash) => {
      const code = codes.get(hash) ?? null;
      codes.delete(hash);
      return code;
    },
    createSession: async (input) => {
      const session = { ...input, id: `s${++id}`, previousRefreshHash: null, rotatedAt: null };
      sessions.set(session.id, session);
      return session;
    },
    findSession: async (key) => sessions.get(key) ?? null,
    findSessionByRefresh: async (hash) =>
      [...sessions.values()].find((s) => s.refreshHash === hash || s.previousRefreshHash === hash) ?? null,
    rotateSession: async (key, from, to, rotatedAt, expiresAt) => {
      const session = sessions.get(key);
      if (!session || session.refreshHash !== from) return false;
      sessions.set(key, { ...session, refreshHash: to, previousRefreshHash: from, rotatedAt, expiresAt });
      return true;
    },
    deleteSession: async (key) => void sessions.delete(key),
  };
}

function setup(allowCustomScheme = true) {
  let clock = Date.now();
  const server = createMobileAuthServer({
    store: memoryStore(),
    origin: issuer,
    secret,
    tenantFor: async () => "t1",
    confirmMembership: async () => true,
    allowCustomScheme,
    now: () => new Date(clock),
  });
  const begin = (clientId: MobileClientId = EXPO_CLIENT_ID, redirectUri = APP_REDIRECT_URI) =>
    startSignIn({ issuer, clientId, redirectUri }, crypto);
  async function grant(clientId: MobileClientId = EXPO_CLIENT_ID, redirectUri = APP_REDIRECT_URI) {
    const { url, pending } = await begin(clientId, redirectUri);
    const check = server.check(new URL(url).searchParams);
    if (!check.ok) throw new Error(check.error);
    return finishSignIn(pending, await server.approve(check.request, "u1"));
  }
  const exchange = (g: Awaited<ReturnType<typeof grant>>, clientId: string = EXPO_CLIENT_ID) =>
    server.token(new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, code: g.code, code_verifier: g.verifier, redirect_uri: g.redirectUri }));
  const refresh = (token: string) =>
    server.token(new URLSearchParams({ grant_type: "refresh_token", client_id: EXPO_CLIENT_ID, refresh_token: token }));
  return { server, begin, grant, exchange, refresh, advance: (ms: number) => (clock += ms), now: () => clock };
}

describe("mobile auth server", () => {
  it("issues a mobile actor for both redirect styles", async () => {
    const t = setup();
    for (const redirect of [APP_REDIRECT_URI, linkRedirectUri(issuer)]) {
      const tokens = await t.exchange(await t.grant(EXPO_CLIENT_ID, redirect));
      expect(tokens.expires_in).toBe(900);
      expect(await t.server.authenticate(tokens.access_token)).toMatchObject({ userId: "u1", tenantId: "t1", method: "mobile" });
    }
  });

  it("rejects replayed and expired codes and wrong verifiers", async () => {
    const t = setup();
    const g = await t.grant();
    await t.exchange(g);
    await expect(t.exchange(g)).rejects.toThrow("invalid or expired");
    await expect(t.exchange({ ...(await t.grant()), verifier: "x".repeat(43) })).rejects.toThrow("PKCE");
    const late = await t.grant();
    t.advance(61_000);
    await expect(t.exchange(late)).rejects.toThrow("invalid or expired");
  });

  it("rejects unknown clients and unregistered redirects", async () => {
    const t = setup();
    const params = new URL((await t.begin()).url).searchParams;
    for (const [key, value] of [["redirect_uri", "https://evil.test/cb"], ["client_id", "mcpc_abc"], ["client_id", "constructor"], ["code_challenge_method", "plain"]]) {
      const bad = new URLSearchParams(params);
      bad.set(key, value);
      expect(t.server.check(bad).ok).toBe(false);
    }
    expect(setup(false).server.check(params).ok).toBe(false);
    await expect(t.exchange(await t.grant(), "mcpc_abc")).rejects.toThrow("Unknown client");
  });

  it("keeps wrapper and token exchanges apart", async () => {
    const t = setup();
    await expect(t.exchange(await t.grant(CAPACITOR_CLIENT_ID))).rejects.toThrow("invalid or expired");
    const g = await t.grant();
    await expect(t.server.exchangeForWebSession(g.code, g.verifier, g.redirectUri)).rejects.toThrow();
    const w = await t.grant(CAPACITOR_CLIENT_ID);
    expect(await t.server.exchangeForWebSession(w.code, w.verifier, w.redirectUri)).toBe("u1");
  });

  it("tolerates a quick retry and revokes on later reuse", async () => {
    const t = setup();
    const first = await t.exchange(await t.grant());
    const [a, b] = await Promise.all([t.refresh(first.refresh_token), t.refresh(first.refresh_token)]);
    expect(a.refresh_token).toBe(b.refresh_token);
    expect(a.refresh_token).not.toBe(first.refresh_token);
    t.advance(REFRESH_GRACE_MS + 1);
    await expect(t.refresh(first.refresh_token)).rejects.toThrow("already used");
    expect(await t.server.authenticate(a.access_token)).toBeNull();
  });

  it("ends the session on revoke", async () => {
    const t = setup();
    const tokens = await t.exchange(await t.grant());
    await t.server.revoke(tokens.refresh_token);
    expect(await t.server.authenticate(tokens.access_token)).toBeNull();
    await expect(t.refresh(tokens.refresh_token)).rejects.toThrow();
  });

  it("does not mix mobile, MCP, and workspace tokens", async () => {
    const t = setup();
    const sign = (audience: string) =>
      signAccessToken({ sub: "u1", tenantId: "t1", grantId: "s1" }, { secret, issuer, audience, ttlSeconds: 60 });
    const tokens = await t.exchange(await t.grant());
    expect(await t.server.authenticate(sign(`${issuer}/mcp`))).toBeNull();
    expect(await t.server.authenticate(sign(issuer))).toBeNull();
    const deps = {
      findApiKey: async () => null,
      confirmMembership: async () => true,
      verifyJwt: async (token: string) => {
        const c = verifyAccessToken(token, secret, { issuer, audience: issuer });
        return c && { userId: c.sub, tenantId: c.tenantId };
      },
    };
    for (const token of [sign(`${issuer}/mcp`), tokens.access_token]) {
      expect(await authenticateRequest(new Request(issuer, { headers: { authorization: `Bearer ${token}` } }), deps)).toBeNull();
    }
  });
});

describe("mobile auth client", () => {
  it("rejects mismatched callbacks and reports cancellation", async () => {
    const t = setup();
    const { url, pending } = await t.begin();
    const check = t.server.check(new URL(url).searchParams);
    if (!check.ok) throw new Error();
    const callback = await t.server.approve(check.request, "u1");
    expect(() => finishSignIn({ ...pending, state: "other" }, callback)).toThrow("did not match");
    expect(() => finishSignIn({ ...pending, issuer: "https://evil.test" }, callback)).toThrow("did not match");
    expect(() => finishSignIn(pending, "https://evil.test/?code=1")).toThrow("not valid");
    expect(() => finishSignIn(pending, t.server.deny(check.request))).toThrow("cancelled");
  });

  it("refreshes once for parallel calls, survives restarts, and signs out", async () => {
    const t = setup();
    const saved = new Map<string, string>();
    const storage = {
      get: async (k: string) => saved.get(k) ?? null,
      set: async (k: string, v: string) => void saved.set(k, v),
      remove: async (k: string) => void saved.delete(k),
    };
    let refreshes = 0;
    const fakeFetch = (async (input: string, init: RequestInit) => {
      const path = new URL(input).pathname;
      const params = new URLSearchParams(String(init.body ?? ""));
      if (path === "/api/mobile/revoke") {
        await t.server.revoke(params.get("token") ?? "");
        return Response.json({});
      }
      if (path === "/api/mobile/token") {
        if (params.get("grant_type") === "refresh_token") refreshes += 1;
        try {
          return Response.json(await t.server.token(params));
        } catch (error) {
          return Response.json({ error: (error as OAuthError).code }, { status: 400 });
        }
      }
      const actor = await t.server.authenticate(new Headers(init.headers).get("authorization")?.slice(7) ?? "");
      return actor ? Response.json({ ok: true }) : Response.json({ error: "unauthorized" }, { status: 401 });
    }) as typeof fetch;
    const onSignedOut = jest.fn();
    const make = (now = t.now) => createTokenSession({ issuer, clientId: EXPO_CLIENT_ID, storage, fetch: fakeFetch, now, onSignedOut });
    const client = (tokens: ReturnType<typeof make>) => createApiClient({ baseUrl: issuer, tokens, fetch: fakeFetch });

    const frozen = t.now();
    const session = make(() => frozen);
    await session.signIn(await t.grant());
    t.advance(16 * 60_000);
    const api = client(session);
    expect(await Promise.all([api("/api/v1/me"), api("/api/v1/me")])).toEqual([{ ok: true }, { ok: true }]);
    expect(refreshes).toBe(1);

    const restarted = make();
    expect(await restarted.hasSession()).toBe(true);
    expect(await client(restarted)("/api/v1/me")).toEqual({ ok: true });

    await t.server.revoke([...saved.values()][0]);
    await expect(client(restarted)("/api/v1/me")).rejects.toMatchObject({ status: 401 });
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    expect(saved.size).toBe(0);
  });
});
