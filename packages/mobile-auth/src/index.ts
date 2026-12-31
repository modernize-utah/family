export const CAPACITOR_CLIENT_ID = "family-capacitor";
export const EXPO_CLIENT_ID = "family-expo";
export type MobileClientId = typeof CAPACITOR_CLIENT_ID | typeof EXPO_CLIENT_ID;

export const APP_SCHEME = "life.familyis.app";
export const APP_REDIRECT_URI = `${APP_SCHEME}://auth/callback`;
export const LINK_REDIRECT_PATH = "/mobile/auth/callback";
/** Appended to the web view's user agent so the site knows it runs inside the wrapper. */
export const WRAPPER_USER_AGENT = "FamilyWrapper/1";

export function isWrapperUserAgent(userAgent: string | null | undefined): boolean {
  return Boolean(userAgent?.split(/\s+/).includes(WRAPPER_USER_AGENT));
}

export type CryptoProvider = {
  randomBytes: (length: number) => Uint8Array;
  sha256: (input: string) => Promise<Uint8Array>;
};

export type PendingSignIn = {
  issuer: string;
  clientId: MobileClientId;
  redirectUri: string;
  state: string;
  verifier: string;
  createdAt: number;
};

export type SignInGrant = { code: string; verifier: string; redirectUri: string; clientId: MobileClientId };

export class SignInError extends Error {
  constructor(
    message: string,
    readonly cancelled = false,
  ) {
    super(message);
  }
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function base64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += ALPHABET[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += ALPHABET[n & 63];
  }
  return out;
}

export function encodeForm(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}

function decodeForm(query: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const pair of query.split("&")) {
    if (!pair) continue;
    const index = pair.indexOf("=");
    const decode = (value: string) => decodeURIComponent(value.replace(/\+/g, " "));
    try {
      result[decode(index < 0 ? pair : pair.slice(0, index))] = index < 0 ? "" : decode(pair.slice(index + 1));
    } catch {
      throw new SignInError("The sign-in response was not valid");
    }
  }
  return result;
}

export function linkRedirectUri(issuer: string): string {
  return `${issuer.replace(/\/$/, "")}${LINK_REDIRECT_PATH}`;
}

export async function startSignIn(
  options: { issuer: string; clientId: MobileClientId; redirectUri: string; now?: number },
  crypto: CryptoProvider,
): Promise<{ url: string; pending: PendingSignIn }> {
  const issuer = options.issuer.replace(/\/$/, "");
  const verifier = base64Url(crypto.randomBytes(32));
  const state = base64Url(crypto.randomBytes(16));
  const query = encodeForm({
    response_type: "code",
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    code_challenge: base64Url(await crypto.sha256(verifier)),
    code_challenge_method: "S256",
    state,
  });
  return {
    url: `${issuer}/oauth/mobile?${query}`,
    pending: {
      issuer,
      clientId: options.clientId,
      redirectUri: options.redirectUri,
      state,
      verifier,
      createdAt: options.now ?? Date.now(),
    },
  };
}

export function isCallbackUrl(url: string, redirectUri: string): boolean {
  return url === redirectUri || url.startsWith(`${redirectUri}?`);
}

const PENDING_TTL_MS = 15 * 60 * 1000;

export function finishSignIn(pending: PendingSignIn, callbackUrl: string, now = Date.now()): SignInGrant {
  if (!isCallbackUrl(callbackUrl, pending.redirectUri) || callbackUrl.includes("#")) {
    throw new SignInError("The sign-in response was not valid");
  }
  if (now - pending.createdAt > PENDING_TTL_MS) {
    throw new SignInError("Sign-in took too long. Try again.");
  }
  const params = decodeForm(callbackUrl.slice(pending.redirectUri.length + 1));
  if (params.state !== pending.state || params.iss !== pending.issuer) {
    throw new SignInError("The sign-in response did not match. Try again.");
  }
  if (params.error) {
    throw params.error === "access_denied"
      ? new SignInError("Sign-in was cancelled", true)
      : new SignInError("Sign-in could not be completed. Try again.");
  }
  if (!params.code) {
    throw new SignInError("The sign-in response was not valid");
  }
  return { code: params.code, verifier: pending.verifier, redirectUri: pending.redirectUri, clientId: pending.clientId };
}

export type SecureStorage = {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

type TokenResponse = { access_token: string; refresh_token: string; expires_in: number };

const REFRESH_KEY = "family.refresh_token";

/** Holds the access token in memory and the refresh token in secure storage. */
export function createTokenSession(options: {
  issuer: string;
  clientId: MobileClientId;
  storage: SecureStorage;
  fetch?: typeof fetch;
  now?: () => number;
  onSignedOut?: () => void;
}) {
  const { storage, clientId } = options;
  const issuer = options.issuer.replace(/\/$/, "");
  const now = options.now ?? Date.now;
  let access: { token: string; expiresAt: number } | null = null;
  let refreshing: Promise<string | null> | null = null;
  let generation = 0;

  const post = (path: string, params: Record<string, string>) =>
    (options.fetch ?? fetch)(`${issuer}${path}`, {
      method: "POST",
      credentials: "omit",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: encodeForm({ client_id: clientId, ...params }),
    });

  async function store(response: Response, started: number) {
    const body = (await response.json()) as TokenResponse;
    if (started !== generation) {
      void post("/api/mobile/revoke", { token: body.refresh_token }).catch(() => undefined);
      return null;
    }
    await storage.set(REFRESH_KEY, body.refresh_token);
    access = { token: body.access_token, expiresAt: now() + body.expires_in * 1000 };
    return body.access_token;
  }

  async function clear() {
    generation += 1;
    access = null;
    refreshing = null;
    await storage.remove(REFRESH_KEY);
  }

  async function runRefresh(): Promise<string | null> {
    const started = generation;
    const refreshToken = await storage.get(REFRESH_KEY);
    if (!refreshToken) {
      return null;
    }
    const response = await post("/api/mobile/token", { grant_type: "refresh_token", refresh_token: refreshToken });
    if (response.ok) {
      return store(response, started);
    }
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    if (response.status === 400 && body?.error === "invalid_grant") {
      if (started === generation) {
        await clear();
        options.onSignedOut?.();
      }
      return null;
    }
    // Network and server failures keep the session so a later attempt can succeed.
    throw new Error("Could not reach Family. Check your connection and try again.");
  }

  function refresh() {
    if (!refreshing) {
      const current = runRefresh().finally(() => {
        if (refreshing === current) refreshing = null;
      });
      refreshing = current;
    }
    return refreshing;
  }

  return {
    hasSession: async () => Boolean(await storage.get(REFRESH_KEY)),
    async signIn(grant: SignInGrant) {
      await clear();
      const started = generation;
      const response = await post("/api/mobile/token", {
        grant_type: "authorization_code",
        code: grant.code,
        code_verifier: grant.verifier,
        redirect_uri: grant.redirectUri,
      });
      if (!response.ok || !(await store(response, started))) {
        throw new SignInError("Sign-in could not be completed. Try again.");
      }
    },
    getAccessToken: async () => (access && access.expiresAt - 30_000 > now() ? access.token : refresh()),
    refreshAccessToken: async (rejected: string) => (access && access.token !== rejected ? access.token : refresh()),
    async signOut() {
      const token = await storage.get(REFRESH_KEY);
      await clear();
      if (token) {
        await post("/api/mobile/revoke", { token }).catch(() => undefined);
      }
    },
  };
}

export type TokenSession = ReturnType<typeof createTokenSession>;
