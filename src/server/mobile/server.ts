import { createHmac } from "node:crypto";
import { APP_REDIRECT_URI, CAPACITOR_CLIENT_ID, EXPO_CLIENT_ID, linkRedirectUri, type MobileClientId } from "@family/mobile-auth";
import type { Actor } from "@/server/auth/actor";
import { signAccessToken, verifyAccessToken } from "@/server/auth/jwt";
import { randomToken, sha256, validChallenge, verifyPkce } from "@/server/oauth/pkce";
import { OAuthError } from "@/server/oauth/server";

const CODE_TTL_MS = 60 * 1000;
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const REFRESH_GRACE_MS = 30 * 1000;

/** First-party clients are fixed here. Registered MCP clients live elsewhere and never match. */
const CLIENTS: Record<MobileClientId, "cookie" | "token"> = {
  [CAPACITOR_CLIENT_ID]: "cookie",
  [EXPO_CLIENT_ID]: "token",
};

export type MobileAuthCode = {
  hash: string;
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  expiresAt: Date;
};

export type MobileSession = {
  id: string;
  clientId: string;
  userId: string;
  refreshHash: string;
  previousRefreshHash: string | null;
  rotatedAt: Date | null;
  expiresAt: Date;
};

export type MobileAuthStore = {
  saveCode(code: MobileAuthCode): Promise<void>;
  /** Returns and deletes a code atomically. */
  takeCode(hash: string): Promise<MobileAuthCode | null>;
  createSession(session: Pick<MobileSession, "clientId" | "userId" | "refreshHash" | "expiresAt">): Promise<MobileSession>;
  findSession(id: string): Promise<MobileSession | null>;
  findSessionByRefresh(hash: string): Promise<MobileSession | null>;
  /** Replaces the refresh hash only if it still matches. */
  rotateSession(id: string, from: string, to: string, rotatedAt: Date, expiresAt: Date): Promise<boolean>;
  deleteSession(id: string): Promise<void>;
};

export type MobileAuthorizeRequest = { clientId: MobileClientId; redirectUri: string; codeChallenge: string; state: string };
export type MobileAuthorizeCheck = { ok: true; request: MobileAuthorizeRequest } | { ok: false; error: string };

export const mobileAudience = (issuer: string) => `${new URL(issuer).origin}#mobile`;

const isClient = (id: string): id is MobileClientId => Object.hasOwn(CLIENTS, id);
const invalidGrant = (message: string) => new OAuthError("invalid_grant", message);

export function createMobileAuthServer(deps: {
  store: MobileAuthStore;
  origin: string;
  secret: string;
  tenantFor: (userId: string) => Promise<string | null>;
  confirmMembership: (userId: string, tenantId: string) => Promise<boolean>;
  allowCustomScheme?: boolean;
  now?: () => Date;
}) {
  const { store, secret } = deps;
  const now = deps.now ?? (() => new Date());
  const issuer = new URL(deps.origin).origin;
  const audience = mobileAudience(issuer);
  const redirects = [
    ...(issuer.startsWith("https:") ? [linkRedirectUri(issuer)] : []),
    ...(deps.allowCustomScheme === false ? [] : [APP_REDIRECT_URI]),
  ];

  const redirectWith = (redirectUri: string, params: Record<string, string>) =>
    `${redirectUri}?${new URLSearchParams({ ...params, iss: issuer })}`;

  // The successor is derived from its predecessor so a retry inside the grace window gets the same token.
  const successor = (sessionId: string, token: string) =>
    `fmbr_${createHmac("sha256", secret).update(`mobile-refresh:${sessionId}:${token}`).digest("base64url")}`;

  async function tenant(userId: string) {
    const tenantId = await deps.tenantFor(userId);
    if (!tenantId) {
      throw invalidGrant("This account is no longer available");
    }
    return tenantId;
  }

  async function tokens(session: MobileSession, refreshToken: string) {
    return {
      access_token: signAccessToken(
        { sub: session.userId, tenantId: await tenant(session.userId), grantId: session.id },
        { secret, issuer, audience, ttlSeconds: ACCESS_TTL_SECONDS, now: now() },
      ),
      token_type: "Bearer",
      expires_in: ACCESS_TTL_SECONDS,
      refresh_token: refreshToken,
    };
  }

  async function redeem(clientId: MobileClientId, code: string, verifier: string, redirectUri: string) {
    const record = code ? await store.takeCode(sha256(code)) : null;
    if (!record || record.expiresAt <= now() || record.clientId !== clientId || record.redirectUri !== redirectUri) {
      throw invalidGrant("The authorization code is invalid or expired");
    }
    if (!verifyPkce(verifier, record.codeChallenge)) {
      throw invalidGrant("PKCE verification failed");
    }
    return record;
  }

  const verify = (token: string) => verifyAccessToken(token, secret, { issuer, audience, now: now() });
  const expiry = () => new Date(now().getTime() + REFRESH_TTL_MS);

  async function refresh(clientId: string, token: string, retry = true): Promise<Awaited<ReturnType<typeof tokens>>> {
    const hash = sha256(token);
    const session = token ? await store.findSessionByRefresh(hash) : null;
    if (!session || session.expiresAt <= now() || session.clientId !== clientId) {
      throw invalidGrant("The refresh token is invalid or expired");
    }
    const next = successor(session.id, token);
    if (session.refreshHash !== hash) {
      const recent = session.rotatedAt && now().getTime() - session.rotatedAt.getTime() <= REFRESH_GRACE_MS;
      if (recent && sha256(next) === session.refreshHash) {
        return tokens(session, next);
      }
      await store.deleteSession(session.id);
      throw invalidGrant("The refresh token was already used");
    }
    if (!(await store.rotateSession(session.id, hash, sha256(next), now(), expiry()))) {
      // A concurrent refresh won. Look again so this one can use the grace window.
      if (retry) {
        return refresh(clientId, token, false);
      }
      throw invalidGrant("The refresh token is invalid or expired");
    }
    return tokens(session, next);
  }

  return {
    issuer,

    check(params: URLSearchParams): MobileAuthorizeCheck {
      const clientId = params.get("client_id") ?? "";
      const redirectUri = params.get("redirect_uri") ?? "";
      const codeChallenge = params.get("code_challenge") ?? "";
      const state = params.get("state") ?? "";
      if (!isClient(clientId) || !redirects.includes(redirectUri)) {
        return { ok: false, error: "This app is not recognized." };
      }
      if (
        params.get("response_type") !== "code" ||
        !validChallenge(codeChallenge, params.get("code_challenge_method")) ||
        !/^[A-Za-z0-9_-]{16,128}$/.test(state)
      ) {
        return { ok: false, error: "This sign-in link is not valid. Start again from the app." };
      }
      return { ok: true, request: { clientId, redirectUri, codeChallenge, state } };
    },

    deny: (request: MobileAuthorizeRequest) =>
      redirectWith(request.redirectUri, { error: "access_denied", state: request.state }),

    async approve(request: MobileAuthorizeRequest, userId: string) {
      await tenant(userId);
      const code = randomToken("fmbc_");
      await store.saveCode({
        hash: sha256(code),
        clientId: request.clientId,
        userId,
        redirectUri: request.redirectUri,
        codeChallenge: request.codeChallenge,
        expiresAt: new Date(now().getTime() + CODE_TTL_MS),
      });
      return redirectWith(request.redirectUri, { code, state: request.state });
    },

    /** Redeems a wrapper code and returns the user who gets a web session. */
    async exchangeForWebSession(code: string, verifier: string, redirectUri: string) {
      const record = await redeem(CAPACITOR_CLIENT_ID, code, verifier, redirectUri);
      await tenant(record.userId);
      return record.userId;
    },

    async token(params: URLSearchParams) {
      const clientId = params.get("client_id") ?? "";
      if (!isClient(clientId) || CLIENTS[clientId] !== "token") {
        throw new OAuthError("invalid_client", "Unknown client", 401);
      }
      const grantType = params.get("grant_type");
      if (grantType === "refresh_token") {
        return refresh(clientId, params.get("refresh_token") ?? "");
      }
      if (grantType !== "authorization_code") {
        throw new OAuthError("unsupported_grant_type", "Unsupported grant type");
      }
      const record = await redeem(
        clientId,
        params.get("code") ?? "",
        params.get("code_verifier") ?? "",
        params.get("redirect_uri") ?? "",
      );
      const refreshToken = randomToken("fmbr_");
      const session = await store.createSession({
        clientId,
        userId: record.userId,
        refreshHash: sha256(refreshToken),
        expiresAt: expiry(),
      });
      return tokens(session, refreshToken);
    },

    async revoke(token: string) {
      if (!token) {
        return;
      }
      const id = verify(token)?.grantId ?? (await store.findSessionByRefresh(sha256(token)))?.id;
      if (id) {
        await store.deleteSession(id);
      }
    },

    async authenticate(token: string): Promise<Actor | null> {
      const claims = verify(token);
      if (!claims?.grantId) {
        return null;
      }
      const session = await store.findSession(claims.grantId);
      if (!session || session.expiresAt <= now() || session.userId !== claims.sub) {
        return null;
      }
      if (!(await deps.confirmMembership(claims.sub, claims.tenantId))) {
        return null;
      }
      return { tenantId: claims.tenantId, userId: claims.sub, method: "mobile", mobileSessionId: session.id };
    },
  };
}

export type MobileAuthServer = ReturnType<typeof createMobileAuthServer>;
