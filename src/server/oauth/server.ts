import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { signAccessToken, verifyAccessToken } from "@/server/auth/jwt";

export const MCP_SCOPE = "mcp";
const CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REGISTRATIONS_PER_HOUR = 200;

export type OAuthClient = { id: string; name: string; redirectUris: string[] };
export type OAuthCode = {
  hash: string;
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string;
  scope: string;
  expiresAt: Date;
};
export type OAuthGrant = {
  id: string;
  clientId: string;
  userId: string;
  resource: string;
  scope: string;
  refreshHash: string;
  previousRefreshHash: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
};

export type OAuthStore = {
  createClient(client: Omit<OAuthClient, "id">): Promise<OAuthClient>;
  countClientsSince(since: Date): Promise<number>;
  findClient(id: string): Promise<OAuthClient | null>;
  saveCode(code: OAuthCode): Promise<void>;
  /** Returns and deletes a code atomically. */
  takeCode(hash: string): Promise<OAuthCode | null>;
  createGrant(grant: Omit<OAuthGrant, "id" | "createdAt" | "revokedAt" | "previousRefreshHash">): Promise<OAuthGrant>;
  findGrant(id: string): Promise<OAuthGrant | null>;
  findGrantByRefresh(hash: string): Promise<OAuthGrant | null>;
  /** Replaces the refresh hash only if it still matches. */
  rotateGrant(id: string, from: string, to: string, expiresAt: Date): Promise<boolean>;
  revokeGrant(id: string, userId?: string): Promise<boolean>;
  listGrants(userId: string): Promise<Array<OAuthGrant & { clientName: string }>>;
};

export class OAuthError extends Error {
  constructor(
    readonly code: string,
    description: string,
    readonly status = 400,
  ) {
    super(description);
  }
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const random = (prefix: string) => `${prefix}${randomBytes(32).toString("base64url")}`;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const APP_SCHEMES = new Set(["cursor:", "vscode:", "vscode-insiders:", "claude:", "windsurf:", "raycast:", "zed:"]);

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function validRedirectUri(value: string): boolean {
  const url = value.length <= 2000 ? parseUrl(value) : null;
  if (!url || value.includes("#") || url.username || url.password) {
    return false;
  }
  if (url.protocol === "http:") {
    return LOOPBACK.has(url.hostname);
  }
  // Native apps use known or reverse-domain private-use schemes (RFC 8252).
  return url.protocol === "https:" || APP_SCHEMES.has(url.protocol) || /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+:$/.test(url.protocol);
}

function redirectMatches(registered: string[], requested: string): boolean {
  if (registered.includes(requested)) {
    return true;
  }
  const url = parseUrl(requested);
  if (!url || url.protocol !== "http:" || !LOOPBACK.has(url.hostname) || !validRedirectUri(requested)) {
    return false;
  }
  // Loopback clients pick a port at runtime (RFC 8252).
  return registered.some((candidate) => {
    const other = parseUrl(candidate);
    return (
      other?.protocol === "http:" &&
      other.hostname === url.hostname &&
      other.pathname === url.pathname &&
      other.search === url.search
    );
  });
}

export type AuthorizeRequest = {
  client: OAuthClient;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  resource: string;
  scope: string;
};

export type AuthorizeCheck =
  | { ok: true; request: AuthorizeRequest }
  | { ok: false; error: string; redirect: string | null };

export function createOAuthServer(deps: {
  store: OAuthStore;
  origin: string;
  secret: string;
  tenantFor: (userId: string) => Promise<string | null>;
  now?: () => Date;
}) {
  const { store, secret } = deps;
  const now = deps.now ?? (() => new Date());
  const issuer = new URL(deps.origin).origin;
  const resource = `${issuer}/mcp`;
  const sameResource = (value: string | null | undefined) => !value || value.replace(/\/$/, "") === resource;

  function redirectWith(redirectUri: string, params: Record<string, string | null>) {
    const url = new URL(redirectUri);
    for (const [key, value] of Object.entries({ ...params, iss: issuer })) {
      if (value !== null) {
        url.searchParams.set(key, value);
      }
    }
    return url.toString();
  }

  async function tokens(grant: Pick<OAuthGrant, "id" | "userId" | "scope">, refreshToken: string) {
    const tenantId = await deps.tenantFor(grant.userId);
    if (!tenantId) {
      throw new OAuthError("invalid_grant", "This account is no longer available");
    }
    return {
      access_token: signAccessToken(
        { sub: grant.userId, tenantId, grantId: grant.id },
        { secret, issuer, audience: resource, ttlSeconds: ACCESS_TTL_SECONDS, now: now() },
      ),
      token_type: "Bearer",
      expires_in: ACCESS_TTL_SECONDS,
      refresh_token: refreshToken,
      scope: grant.scope,
    };
  }

  const verify = (token: string) => verifyAccessToken(token, secret, { issuer, audience: resource, now: now() });

  return {
    resource,

    protectedResourceMetadata: () => ({
      resource,
      authorization_servers: [issuer],
      scopes_supported: [MCP_SCOPE],
      bearer_methods_supported: ["header"],
      resource_name: "Family",
    }),

    authorizationServerMetadata: () => ({
      issuer,
      authorization_endpoint: `${issuer}/oauth/authorize`,
      token_endpoint: `${issuer}/api/oauth/token`,
      registration_endpoint: `${issuer}/api/oauth/register`,
      revocation_endpoint: `${issuer}/api/oauth/revoke`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [MCP_SCOPE],
      authorization_response_iss_parameter_supported: true,
    }),

    challenge: (invalid: boolean) =>
      `Bearer ${invalid ? 'error="invalid_token", ' : ""}resource_metadata="${issuer}/.well-known/oauth-protected-resource/mcp", scope="${MCP_SCOPE}"`,

    async register(body: unknown) {
      const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
      const uris = input.redirect_uris;
      if (
        !Array.isArray(uris) ||
        uris.length === 0 ||
        uris.length > 10 ||
        !uris.every((uri) => typeof uri === "string" && validRedirectUri(uri))
      ) {
        throw new OAuthError("invalid_redirect_uri", "Provide valid https, loopback, or app redirect URIs");
      }
      if ((await store.countClientsSince(new Date(now().getTime() - 3_600_000))) >= REGISTRATIONS_PER_HOUR) {
        throw new OAuthError("temporarily_unavailable", "Too many registrations. Try again later.", 429);
      }
      const name =
        (typeof input.client_name === "string" ? input.client_name.replace(/[\p{C}]/gu, "").trim().slice(0, 80) : "") ||
        "Unnamed agent";
      const client = await store.createClient({ name, redirectUris: uris as string[] });
      return {
        client_id: client.id,
        client_id_issued_at: Math.floor(now().getTime() / 1000),
        client_name: client.name,
        redirect_uris: client.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: MCP_SCOPE,
      };
    },

    async check(params: URLSearchParams): Promise<AuthorizeCheck> {
      const client = await store.findClient(params.get("client_id") ?? "");
      if (!client) {
        return { ok: false, error: "This agent is not registered.", redirect: null };
      }
      const redirectUri = params.get("redirect_uri") ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : "");
      if (!redirectMatches(client.redirectUris, redirectUri)) {
        return { ok: false, error: "This agent's return address is not registered.", redirect: null };
      }
      const state = params.get("state");
      const fail = (error: string, description: string): AuthorizeCheck => ({
        ok: false,
        error: description,
        redirect: redirectWith(redirectUri, { error, error_description: description, state }),
      });
      if (params.get("response_type") !== "code") {
        return fail("unsupported_response_type", "Only the code response type is supported");
      }
      const codeChallenge = params.get("code_challenge") ?? "";
      if (params.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
        return fail("invalid_request", "PKCE with S256 is required");
      }
      if (!sameResource(params.get("resource"))) {
        return fail("invalid_target", "Unknown resource");
      }
      return { ok: true, request: { client, redirectUri, codeChallenge, state, resource, scope: MCP_SCOPE } };
    },

    deny: (request: AuthorizeRequest) =>
      redirectWith(request.redirectUri, { error: "access_denied", state: request.state }),

    async approve(request: AuthorizeRequest, userId: string) {
      const code = random("fmc_");
      await store.saveCode({
        hash: sha256(code),
        clientId: request.client.id,
        userId,
        redirectUri: request.redirectUri,
        codeChallenge: request.codeChallenge,
        resource: request.resource,
        scope: request.scope,
        expiresAt: new Date(now().getTime() + CODE_TTL_MS),
      });
      return redirectWith(request.redirectUri, { code, state: request.state });
    },

    async token(params: URLSearchParams) {
      const grantType = params.get("grant_type");
      const clientId = params.get("client_id") ?? "";
      if (!sameResource(params.get("resource"))) {
        throw new OAuthError("invalid_target", "Unknown resource");
      }
      const refreshToken = random("fmr_");
      const expiresAt = new Date(now().getTime() + REFRESH_TTL_MS);

      if (grantType === "authorization_code") {
        const code = await store.takeCode(sha256(params.get("code") ?? ""));
        const verifier = params.get("code_verifier") ?? "";
        const redirectUri = params.get("redirect_uri");
        if (
          !code ||
          code.expiresAt <= now() ||
          code.clientId !== clientId ||
          (redirectUri !== null && redirectUri !== code.redirectUri)
        ) {
          throw new OAuthError("invalid_grant", "The authorization code is invalid or expired");
        }
        const expected = Buffer.from(code.codeChallenge);
        const actual = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
        if (
          !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) ||
          expected.length !== actual.length ||
          !timingSafeEqual(expected, actual)
        ) {
          throw new OAuthError("invalid_grant", "PKCE verification failed");
        }
        const grant = await store.createGrant({
          clientId,
          userId: code.userId,
          resource: code.resource,
          scope: code.scope,
          refreshHash: sha256(refreshToken),
          expiresAt,
        });
        return tokens(grant, refreshToken);
      }

      if (grantType === "refresh_token") {
        const hash = sha256(params.get("refresh_token") ?? "");
        const grant = await store.findGrantByRefresh(hash);
        if (!grant || grant.revokedAt || grant.expiresAt <= now() || grant.clientId !== clientId) {
          throw new OAuthError("invalid_grant", "The refresh token is invalid or expired");
        }
        if (grant.refreshHash !== hash || !(await store.rotateGrant(grant.id, hash, sha256(refreshToken), expiresAt))) {
          // A rotated token came back, so treat the grant as compromised.
          await store.revokeGrant(grant.id);
          throw new OAuthError("invalid_grant", "The refresh token was already used");
        }
        return tokens(grant, refreshToken);
      }

      throw new OAuthError("unsupported_grant_type", "Unsupported grant type");
    },

    async revoke(token: string) {
      const grantId = verify(token)?.grantId ?? (await store.findGrantByRefresh(sha256(token)))?.id;
      if (grantId) {
        await store.revokeGrant(grantId);
      }
    },

    async authenticate(token: string) {
      const claims = verify(token);
      if (!claims?.grantId) {
        return null;
      }
      const grant = await store.findGrant(claims.grantId);
      if (!grant || grant.revokedAt || grant.expiresAt <= now() || grant.userId !== claims.sub) {
        return null;
      }
      return { userId: claims.sub, tenantId: claims.tenantId };
    },

    async connections(userId: string) {
      return (await store.listGrants(userId))
        .filter((grant) => !grant.revokedAt && grant.expiresAt > now())
        .map((grant) => ({ id: grant.id, name: grant.clientName, createdAt: grant.createdAt.toISOString() }));
    },

    disconnect: (userId: string, id: string) => store.revokeGrant(id, userId),
  };
}

export type OAuthServer = ReturnType<typeof createOAuthServer>;
