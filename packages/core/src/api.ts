export type ApiClient = <T>(path: string, init?: RequestInit) => Promise<T>;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type TokenSource = {
  /** Returns a usable access token, refreshing an expired one first. */
  getAccessToken: () => Promise<string | null>;
  /** Replaces a token the server rejected. Resolves to null when the session is over. */
  refreshAccessToken: (rejected: string) => Promise<string | null>;
};

export type ApiClientOptions = {
  baseUrl?: string;
  credentials?: RequestCredentials;
  tokens?: TokenSource;
  fetch?: typeof fetch;
};

function plainHeaders(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) {
    return {};
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  if (typeof (headers as Headers).forEach === "function") {
    const result: Record<string, string> = {};
    (headers as Headers).forEach((value, key) => {
      result[key] = value;
    });
    return result;
  }
  return { ...(headers as Record<string, string>) };
}

/** fetch that adds the base URL and bearer token, and retries once after a 401. */
export function createAuthorizedFetch(options: ApiClientOptions) {
  const base = (options.baseUrl ?? "").replace(/\/$/, "");
  return async (path: string, init: RequestInit = {}): Promise<Response> => {
    const send = options.fetch ?? fetch;
    const request: RequestInit = { credentials: options.credentials ?? "omit", ...init };
    if (!options.tokens) {
      return send(`${base}${path}`, request);
    }
    const withToken = (token: string | null) =>
      send(`${base}${path}`, {
        ...request,
        headers: { ...plainHeaders(init.headers), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      });
    const token = await options.tokens.getAccessToken();
    const response = await withToken(token);
    if (response.status !== 401 || !token) {
      return response;
    }
    const next = await options.tokens.refreshAccessToken(token);
    return next ? withToken(next) : response;
  };
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const send = createAuthorizedFetch(options);
  return async function api<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await send(path, {
      ...init,
      headers: {
        ...(init?.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}),
        ...plainHeaders(init?.headers),
      },
    });
    if (response.status === 204) {
      return undefined as T;
    }
    const body = (await response.json().catch(() => null)) as { error?: string } | T | null;
    if (!response.ok) {
      const message = body && typeof body === "object" && "error" in body && body.error ? body.error : "Request failed";
      throw new ApiError(message, response.status);
    }
    return body as T;
  };
}
